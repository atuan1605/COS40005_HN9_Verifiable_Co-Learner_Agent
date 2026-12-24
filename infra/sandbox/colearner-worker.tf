# The Learning event queue and the Co-learner worker (ADR 0025). The Nuxt server sends Learning
# events; the worker analyses them with the server's own Co-learner code, bundled by
# `pnpm build:worker` in web/ into web/.output/colearner-worker.zip.
#
# 1. terraform apply creates the queues and the server's send permission. Leave worker_zip empty
#    until the bundle is built; the function is created on the apply that sets it.
# 2. cd web && pnpm build:worker
# 3. terraform apply -var worker_zip=../../web/.output/colearner-worker.zip with the secrets
#    supabase_url, supabase_secret_key and model_api_key (TF_VAR_ environment variables).
# 4. Set NUXT_LEARNING_EVENT_QUEUE_URL, NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_URL and
#    NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_ARN on the Vercel project from the outputs, then turn
#    the Asynchronous Co-learner switch on in /admin/settings.

locals {
  worker_name      = "colearner-worker"
  worker_log_group = "/aws/lambda/colearner-worker"
  # Starting values from Spec 08, to tune by load test.
  worker_timeout     = 60
  worker_batch_size  = 5
  worker_concurrency = 5
}

resource "aws_sqs_queue" "learning_events_dead" {
  name                      = "colearner-learning-events-dead"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "learning_events" {
  name                       = "colearner-learning-events"
  visibility_timeout_seconds = local.worker_timeout * 6
  message_retention_seconds  = 345600

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.learning_events_dead.arn
    maxReceiveCount     = 3
  })
}

# Only the Learning event queue may move its dead letters back.
resource "aws_sqs_queue_redrive_allow_policy" "learning_events_dead" {
  queue_url = aws_sqs_queue.learning_events_dead.id

  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.learning_events.arn]
  })
}

resource "aws_iam_user_policy" "learning_events" {
  name = "send-learning-events"
  user = aws_iam_user.server.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "SendLearningEvents"
        Effect   = "Allow"
        Action   = "sqs:SendMessage"
        Resource = aws_sqs_queue.learning_events.arn
      },
      {
        Sid      = "ReadQueueDepth"
        Effect   = "Allow"
        Action   = "sqs:GetQueueAttributes"
        Resource = [aws_sqs_queue.learning_events.arn, aws_sqs_queue.learning_events_dead.arn]
      },
      {
        # The actions SQS requires on the source of a message move task.
        Sid    = "RedriveDeadLearningEvents"
        Effect = "Allow"
        Action = [
          "sqs:StartMessageMoveTask",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
        ]
        Resource = aws_sqs_queue.learning_events_dead.arn
      },
      {
        # GetMetricData names no resource, so it cannot be narrowed to the queue.
        Sid      = "ReadOldestAge"
        Effect   = "Allow"
        Action   = "cloudwatch:GetMetricData"
        Resource = "*"
      },
    ]
  })
}

# A stalled worker is noticed when the oldest Learning event has waited 15 minutes.
resource "aws_sns_topic" "learning_events_alarm" {
  name = "colearner-learning-events-alarm"
}

resource "aws_sns_topic_subscription" "learning_events_alarm" {
  topic_arn = aws_sns_topic.learning_events_alarm.arn
  protocol  = "email"
  endpoint  = var.budget_alert_email
}

resource "aws_cloudwatch_metric_alarm" "learning_events_oldest_age" {
  alarm_name          = "colearner-learning-events-oldest-age"
  alarm_description   = "The oldest Learning event has waited more than 15 minutes; the Co-learner worker may be stalled."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateAgeOfOldestMessage"
  dimensions          = { QueueName = aws_sqs_queue.learning_events.name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 900
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.learning_events_alarm.arn]
  ok_actions          = [aws_sns_topic.learning_events_alarm.arn]
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = local.worker_log_group
  retention_in_days = 7
}

resource "aws_iam_role" "worker" {
  name = local.worker_name

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "worker" {
  name = local.worker_name
  role = aws_iam_role.worker.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "ConsumeLearningEvents"
        Effect = "Allow"
        Action = [
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:ChangeMessageVisibility",
        ]
        Resource = aws_sqs_queue.learning_events.arn
      },
      {
        Sid    = "OwnLogs"
        Effect = "Allow"
        Action = [
          "logs:CreateLogStream",
          "logs:PutLogEvents",
        ]
        Resource = [
          "arn:aws:logs:${local.region}:${data.aws_caller_identity.current.account_id}:log-group:${local.worker_log_group}",
          "arn:aws:logs:${local.region}:${data.aws_caller_identity.current.account_id}:log-group:${local.worker_log_group}:*",
        ]
      },
    ]
  })
}

# Outside the VPC, so it reaches Supabase and the model provider.
resource "aws_lambda_function" "worker" {
  count            = var.worker_zip == "" ? 0 : 1
  function_name    = local.worker_name
  role             = aws_iam_role.worker.arn
  runtime          = "nodejs22.x"
  handler          = "index.handler"
  filename         = var.worker_zip
  source_code_hash = filebase64sha256(var.worker_zip)
  memory_size      = 512
  timeout          = local.worker_timeout
  architectures    = ["x86_64"]

  environment {
    variables = {
      SUPABASE_URL        = var.supabase_url
      SUPABASE_SECRET_KEY = var.supabase_secret_key
      MODEL_API_KEY       = var.model_api_key
      MODEL_BASE_URL      = var.model_base_url
      MODEL_NAME          = var.model_name
      VERIFY_SHIELD       = var.verify_shield
    }
  }

  depends_on = [
    aws_iam_role_policy.worker,
    aws_cloudwatch_log_group.worker,
  ]
}

resource "aws_lambda_event_source_mapping" "worker" {
  count                   = var.worker_zip == "" ? 0 : 1
  event_source_arn        = aws_sqs_queue.learning_events.arn
  function_name           = aws_lambda_function.worker[0].arn
  batch_size              = local.worker_batch_size
  function_response_types = ["ReportBatchItemFailures"]

  scaling_config {
    maximum_concurrency = local.worker_concurrency
  }
}

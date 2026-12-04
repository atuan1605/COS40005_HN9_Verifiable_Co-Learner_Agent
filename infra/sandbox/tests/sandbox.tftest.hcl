mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }
}

variables {
  budget_alert_email = "owner@example.com"
  image_uri          = "123456789012.dkr.ecr.ap-southeast-2.amazonaws.com/colearner-sandbox:0123abc"
}

run "sydney_sandbox" {
  command = plan

  assert {
    condition     = aws_cloudwatch_log_group.sandbox.retention_in_days == 7
    error_message = "The log group is kept for seven days."
  }

  assert {
    condition     = aws_budgets_budget.monthly.limit_amount == "50"
    error_message = "The budget alert is 50 dollars a month."
  }

  assert {
    condition     = aws_lambda_function.sandbox[0].memory_size == 512
    error_message = "The function allows 512 MB."
  }

  assert {
    condition     = length(aws_security_group.sandbox.egress) == 0 && length(aws_security_group.sandbox.ingress) == 0
    error_message = "The function security group has no traffic rules."
  }

  assert {
    condition     = strcontains(aws_iam_user_policy.invoke.policy, "lambda:InvokeFunction") && strcontains(aws_iam_user_policy.invoke.policy, "function:colearner-sandbox")
    error_message = "The server user can only invoke the sandbox function."
  }

  assert {
    condition     = strcontains(aws_iam_role_policy.sandbox.policy, "logs:PutLogEvents") && strcontains(aws_iam_role_policy.sandbox.policy, "/aws/lambda/colearner-sandbox") && !strcontains(aws_iam_role_policy.sandbox.policy, "s3:")
    error_message = "The function role writes its own log group and has no object storage."
  }
}

run "learning_event_queue" {
  command = plan

  # The queues' ARNs are known at plan time here, so the policies that name them can be checked.
  override_resource {
    target          = aws_sqs_queue.learning_events_dead
    override_during = plan
    values = {
      arn = "arn:aws:sqs:ap-southeast-2:123456789012:colearner-learning-events-dead"
    }
  }

  override_resource {
    target          = aws_sqs_queue.learning_events
    override_during = plan
    values = {
      arn = "arn:aws:sqs:ap-southeast-2:123456789012:colearner-learning-events"
    }
  }

  variables {
    worker_zip = "tests/worker.zip"
  }

  assert {
    condition     = jsondecode(aws_sqs_queue.learning_events.redrive_policy).maxReceiveCount == 3
    error_message = "A Learning event moves to the dead-letter queue after three receives."
  }

  assert {
    condition     = aws_sqs_queue.learning_events.visibility_timeout_seconds > aws_lambda_function.worker[0].timeout
    error_message = "The visibility timeout is longer than the worker's timeout."
  }

  assert {
    condition     = length([for statement in jsondecode(aws_iam_user_policy.learning_events.policy).Statement : statement if statement.Action == "sqs:SendMessage" && statement.Resource == aws_sqs_queue.learning_events.arn]) == 1 && length([for statement in jsondecode(aws_iam_user_policy.learning_events.policy).Statement : statement if contains(flatten([statement.Action]), "sqs:ReceiveMessage") && statement.Resource == aws_sqs_queue.learning_events.arn]) == 0
    error_message = "The server user only sends to the Learning event queue."
  }

  assert {
    condition     = strcontains(aws_iam_user_policy.learning_events.policy, "sqs:StartMessageMoveTask") && strcontains(aws_iam_user_policy.learning_events.policy, "colearner-learning-events-dead")
    error_message = "The server user can redrive the dead-letter queue."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.learning_events_oldest_age.metric_name == "ApproximateAgeOfOldestMessage" && aws_cloudwatch_metric_alarm.learning_events_oldest_age.threshold == 900
    error_message = "An alarm fires when the oldest Learning event has waited 15 minutes."
  }

  assert {
    condition     = contains(aws_lambda_event_source_mapping.worker[0].function_response_types, "ReportBatchItemFailures") && aws_lambda_event_source_mapping.worker[0].batch_size == 5 && aws_lambda_event_source_mapping.worker[0].scaling_config[0].maximum_concurrency == 5
    error_message = "The worker takes small batches, reports failed items and runs at most five at once."
  }

  assert {
    condition     = length(aws_lambda_function.worker[0].vpc_config) == 0
    error_message = "The worker runs outside the VPC so it reaches Supabase and the model provider."
  }
}

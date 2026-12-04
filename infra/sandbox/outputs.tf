output "region" {
  value = local.region
}

output "repository_url" {
  value = aws_ecr_repository.sandbox.repository_url
}

output "function_name" {
  value = local.function_name
}

output "server_user" {
  value = aws_iam_user.server.name
}

output "learning_event_queue_url" {
  value = aws_sqs_queue.learning_events.url
}

output "learning_event_dead_letter_queue_url" {
  value = aws_sqs_queue.learning_events_dead.url
}

output "learning_event_dead_letter_queue_arn" {
  value = aws_sqs_queue.learning_events_dead.arn
}

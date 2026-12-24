variable "budget_alert_email" {
  type        = string
  description = "Address that receives the alert when the monthly cost reaches $50."
}

variable "image_uri" {
  type        = string
  description = "Registry image URI, including the tag. Leave empty until the image has been pushed; the function is created on the apply that sets it."
  default     = ""
}

variable "worker_zip" {
  type        = string
  description = "Path to the Co-learner worker bundle from `pnpm build:worker`. Leave empty until it has been built; the worker and its event source mapping are created on the apply that sets it."
  default     = ""
}

variable "supabase_url" {
  type        = string
  description = "The Supabase project URL the worker reads and writes."
  default     = ""
}

variable "supabase_secret_key" {
  type        = string
  description = "The Supabase secret key for the worker."
  default     = ""
  sensitive   = true
}

variable "model_api_key" {
  type        = string
  description = "The model provider key the worker uses when no model settings are saved."
  default     = ""
  sensitive   = true
}

variable "model_base_url" {
  type        = string
  description = "The model provider address the worker uses when no model settings are saved."
  default     = "https://api.deepseek.com"
}

variable "model_name" {
  type        = string
  description = "The model the worker uses when no model settings are saved."
  default     = "deepseek-flash"
}

variable "verify_shield" {
  type        = string
  description = "The VerifyShield switch the worker records when the administrator has saved none: on unless off, false or 0. Keep it equal to the web server's NUXT_VERIFY_SHIELD."
  default     = "on"
}

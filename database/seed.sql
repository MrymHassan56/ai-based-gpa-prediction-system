-- ============================================================================
-- Seed Configuration for MySQL 8.x (VS Code / Local Execution)
-- Note: User accounts are created through the registration/OTP flow or
-- first-run Admin bootstrap endpoint so passwords are always hashed securely.
-- ============================================================================

USE gpa_prediction_db;

INSERT IGNORE INTO system_config (config_key, config_value) VALUES
  ('risk_low_min_gpa', '3.00'),
  ('risk_medium_min_gpa', '2.30'),
  ('otp_expiry_minutes', '5'),
  ('otp_max_attempts', '5'),
  ('accuracy_target_pct', '85.0');

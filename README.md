# AI Based GPA Prediction System

Cross-platform academic early-warning and GPA prediction workspace implementing the Software Design Document (SDD) modules:

## Project Structure

- `ml_model/` — Dataset generator (`generate_dataset.py`), scikit-learn/XGBoost trainer (`train_models.py`), pure-Python fallback trainer (`train_pure_python.py`), generated dataset (`data/student_performance_dataset.csv`), and serialized model artifacts (`artifacts/trained_models.json`).
- `database/` — MySQL 8.x 3NF schema (`schema.sql`, `seed.sql`) and Node.js SQLite relational engine (`db.ts`) mirroring all SDD tables (`users`, `academic_records`, `prediction_logs`, `system_logs`, `model_metadata`, `otp_verifications`, `notifications`, `messages`, `counselling_sessions`, `system_config`).
- `backend/` & `server.ts` — Express + TypeScript runtime (`server.ts` + `backend/ml_service.ts`) and Python Flask REST backend (`backend/app.py`) with OTP verification, RBAC (`Student`, `Advisor`, `Admin`), dataset upload/retraining, and audit logging.
- `frontend/` & `src/` — React 19 + Tailwind CSS v4 + Three.js 3D Academic Observatory + CSV/XLSX/PDF report exporters.
- `mobile/` — React Native (Expo) cross-platform companion app.

## Running Locally in VS Code

### Option A: Unified Full-Stack (Node.js 22.13+ + Express + Vite + SQLite)
> **Note:** The 1,500-record dataset (`ml_model/data/student_performance_dataset.csv`) and trained model artifact (`ml_model/artifacts/trained_models.json`) are already included, so Python is optional for running the web app.

```bash
npm install --legacy-peer-deps
npm run dev
```

*(Optional — only if you want to regenerate/retrain models via Python; on Windows use `python` or `py` instead of `python3`)*:
```bash
python ml_model/generate_dataset.py
python ml_model/train_pure_python.py
```

### Option B: Python ML + Flask Backend + MySQL + Standalone React Frontend
```bash
# 1. Train ML models with scikit-learn & XGBoost
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r ml_model/requirements.txt
python ml_model/generate_dataset.py
python ml_model/train_models.py

# 2. Initialize MySQL 8.x Database
mysql -u root -p < database/schema.sql
mysql -u root -p ai_gpa_prediction < database/seed.sql

# 3. Run Flask API Backend (port 5000)
python backend/app.py

# 4. Run Standalone React Frontend (new terminal, port 5173)
cd frontend && npm install && npm run dev

# 5. Optional React Native Mobile Client (new terminal)
cd mobile && npm install && npx expo start
```

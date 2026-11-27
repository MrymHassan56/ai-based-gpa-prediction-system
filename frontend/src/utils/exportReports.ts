import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';

export interface ExportRow {
  student_code?: string;
  full_name?: string;
  department?: string;
  semester?: string;
  previous_gpa?: number;
  attendance?: number;
  predicted_gpa?: number;
  risk_level?: string;
  algorithm_used?: string;
  prediction_date?: string;
}

export function exportPredictionsCsv(rows: ExportRow[], filename = 'gpa_predictions_report.csv'): void {
  const headers = [
    'Student ID',
    'Student Name',
    'Department',
    'Semester',
    'Previous GPA',
    'Attendance %',
    'Predicted GPA',
    'Risk Level',
    'Algorithm',
    'Date',
  ];
  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.student_code || '',
        r.full_name || '',
        r.department || '',
        r.semester || '',
        r.previous_gpa ?? '',
        r.attendance ?? '',
        r.predicted_gpa ?? '',
        r.risk_level || '',
        r.algorithm_used || '',
        r.prediction_date || '',
      ]
        .map(escape)
        .join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function exportPredictionsXlsx(rows: ExportRow[], filename = 'gpa_predictions_report.xlsx'): void {
  const formatted = rows.map((r) => ({
    'Student ID': r.student_code || '',
    'Student Name': r.full_name || '',
    Department: r.department || '',
    Semester: r.semester || '',
    'Previous GPA': r.previous_gpa ?? '',
    'Attendance %': r.attendance ?? '',
    'Predicted GPA': r.predicted_gpa ?? '',
    'Risk Level': r.risk_level || '',
    Algorithm: r.algorithm_used || '',
    Date: r.prediction_date || '',
  }));
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'GPA Predictions');
  XLSX.writeFile(wb, filename);
}

export function exportPredictionsPdf(
  rows: ExportRow[],
  title = 'AI Based GPA Prediction System - Institutional Report',
  filename = 'gpa_predictions_report.pdf'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 40, 42);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString()}   |   Total Records: ${rows.length}`, 40, 60);

  let y = 92;
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const cols = [40, 110, 230, 355, 435, 515, 595, 675];
  const headers = ['ID', 'Name', 'Department', 'Prev GPA', 'Attend %', 'Pred GPA', 'Risk', 'Date'];

  doc.setFillColor(241, 245, 249);
  doc.rect(36, y - 14, 765, 20, 'F');
  headers.forEach((h, i) => doc.text(h, cols[i], y));
  y += 20;

  for (const r of rows.slice(0, 32)) {
    if (y > 540) {
      doc.addPage();
      y = 50;
    }
    doc.setTextColor(15, 23, 42);
    doc.text(String(r.student_code || '-').slice(0, 10), cols[0], y);
    doc.text(String(r.full_name || 'Student').slice(0, 20), cols[1], y);
    doc.text(String(r.department || '-').slice(0, 22), cols[2], y);
    doc.text(r.previous_gpa != null ? Number(r.previous_gpa).toFixed(2) : '-', cols[3], y);
    doc.text(r.attendance != null ? `${Number(r.attendance).toFixed(1)}%` : '-', cols[4], y);
    doc.text(r.predicted_gpa != null ? Number(r.predicted_gpa).toFixed(2) : '-', cols[5], y);

    if (r.risk_level === 'High') doc.setTextColor(220, 38, 38);
    else if (r.risk_level === 'Medium') doc.setTextColor(217, 119, 6);
    else doc.setTextColor(22, 163, 74);
    doc.text(String(r.risk_level || '-'), cols[6], y);

    doc.setTextColor(100, 116, 139);
    doc.text(String(r.prediction_date || '-').slice(0, 12), cols[7], y);
    y += 18;
  }

  doc.save(filename);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

import * as XLSX from 'xlsx';
import { native } from '../api';

export interface ExcelSheetSpec {
  name: string;
  rows: any[][];
  colWidths?: number[];
}

export async function saveExcelWorkbook(fileName: string, sheets: ExcelSheetSpec[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    if (s.colWidths) {
      ws['!cols'] = s.colWidths.map((w) => ({ wch: w }));
    }
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return native().saveBinary(fileName, new Uint8Array(out), [{ name: 'Excel Workbook (.xlsx)', extensions: ['xlsx'] }]);
}

export async function downloadSamplePurchaseExcel() {
  return saveExcelWorkbook('Mau_Nhap_Kho_Phu_Tung_GaraPro.xlsx', [
    {
      name: 'NhapKho',
      colWidths: [16, 38, 10, 12, 16, 10, 16, 20, 12],
      rows: [
        ['Mã hàng', 'Tên phụ tùng', 'ĐVT', 'Số lượng', 'Đơn giá nhập', 'VAT %', 'Giá bán đề xuất', 'Nhóm hàng', 'Vị trí kệ'],
        ['LOC-TOY-01', 'Lọc nhớt Toyota Camry/Vios', 'Cái', 20, 68000, 8, 120000, 'Lọc các loại', 'Kệ B1'],
        ['NHOT-5W30', 'Dầu nhớt tổng hợp 5W-30', 'Lít', 40, 115000, 10, 185000, 'Dầu nhớt - Hóa chất', 'Kệ A1'],
        ['BUGI-DENSO', 'Bugi Denso Iridium IK20TT', 'Cái', 16, 195000, 8, 320000, 'Điện - Đánh lửa', 'Kệ D1']
      ]
    }
  ]);
}

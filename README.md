# GaraPro Desktop — Phần mềm Quản lý Gara Sửa chữa Ô tô (.exe)

Phần mềm quản lý Gara ô tô chạy **100% Offline trên Windows**, tích hợp cơ chế **Cài đặt & Tự động cập nhật phần mềm từ xa qua GitHub Releases**.

## 📥 Cài Đặt Nhanh Từ Xa Trên Mọi Máy Windows (3 Cách)

### Cách 1: Chạy 1 dòng lệnh duy nhất trong PowerShell (Không cần mở trình duyệt)
Mở **Windows PowerShell** trên máy tính tại Gara, copy – dán dòng lệnh dưới đây và nhấn **Enter** (tự động tải bản `.exe` mới nhất, cài đặt và tạo icon ngoài Desktop):
```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm https://raw.githubusercontent.com/ntuan25175-source/gara-pro-desktop/main/install.ps1 | iex
```

### Cách 2: Chạy file Script `.bat` tự động 1 chạm
Tải file [`CaiDat_CapNhat_GaraPro_Tu_GitHub.bat`](https://github.com/ntuan25175-source/gara-pro-desktop/releases/latest/download/CaiDat_CapNhat_GaraPro_Tu_GitHub.bat) gửi qua Zalo/USB cho máy Gara → Nhấp đúp chuột là máy tự tải bản mới nhất từ GitHub về cài đặt.

### Cách 3: Tải trực tiếp file Bộ cài `.exe`
* Tải bản cài đặt mới nhất tại: **[Tải GaraPro-CaiDat.exe (GitHub Releases)](https://github.com/ntuan25175-source/gara-pro-desktop/releases/latest)**
* Nhấp đúp file `GaraPro-CaiDat-x.x.x.exe` để tự động cài đặt và tạo biểu tượng **GaraPro - Quan Ly Gara O To** ngoài màn hình Desktop.

---

## 🚀 Các phân hệ chức năng chính
1. **Tiếp nhận Xe – Lệnh sửa chữa – Bảng Tiến độ Kéo-Thả (Kanban 6 bước)**
   * Gõ biển số tự nhận diện khách hàng & xe cũ; kéo – thả thẻ xe tự do 2 chiều giữa các trạng thái (*Mới tiếp nhận ↔ Đã báo giá ↔ Đang sửa chữa ↔ Chờ phụ tùng ↔ KCS/Chờ nghiệm thu ↔ Hoàn tất*).
2. **Báo giá – Nghiệm thu – Quyết toán & Thuế VAT Thông minh**
   * Cột Thuế VAT mặc định **`8%`**, nút chọn nhanh **`0% | 8% | 10%`**, tự động ghi nhớ mức thuế của từng mặt hàng/dịch vụ cho lần sau.
   * Hỗ trợ hạng mục **Gia công ngoài** (tự ghi công nợ NCC gia công) & phân tích **Lãi gộp thực tế trên từng chiếc xe**.
   * Quản lý sản lượng & **Hoa hồng Kỹ thuật viên** (`%` hoặc `Khoán VNĐ`).
   * Xác nhận xử lý **Phụ tùng cũ tháo xe** in thẳng lên Biên bản Nghiệm thu.
3. **Kho Phụ tùng (Xuất – Nhập – Tồn), Quy đổi Đơn vị & Kiểm kê kho**
   * Quy đổi đơn vị chẵn – lẻ (`1 Phuy = 200 Lít`...) và xuất số thập phân (`4.2 Lít`).
   * **4 cách nhập hàng loạt:** Đọc thẳng **Hóa đơn điện tử (`.xml`)**, tải **Excel (`.xlsx`/`.csv`)** đại lý, dán **`Ctrl+V`** từ Excel/Zalo, tích chọn nhiều mã & quét Barcode; hỗ trợ **Nhập nóng xuất thẳng vào xe đang sửa**.
   * Kiểm kê kho tách riêng hàng trên kệ và hàng đang lắp trên xe đang sửa, duyệt cân bằng kho 1 chạm.
4. **Công nợ Khách hàng & Nhà cung cấp (In PDF / Xuất Excel đối chiếu)**
   * Xuất PDF / Excel hoặc in trực tiếp **Biên bản đối chiếu công nợ** theo kỳ kèm mã QR ngân hàng.
5. **Tùy chỉnh Thông tin Gara & Tải lên Mẫu Phiếu In**
   * Tải Logo, Banner, mã QR ngân hàng; chỉnh sửa trực quan hoặc tải mẫu phiếu `.html` / `.json` riêng cho 8 loại chứng từ.

---

## 🔄 Hướng dẫn Bảo trì & Cập nhật Phần mềm Từ Xa
Khi bạn sửa code hoặc nâng cấp tính năng và muốn cập nhật cho các máy Gara ở xa:
1. Tăng số `"version"` trong `package.json` (ví dụ từ `"1.0.0"` lên `"1.0.1"`).
2. Đẩy code và tạo tag phát hành (ví dụ `git tag v1.0.1 && git push origin main --tags`), hoặc vào mục **Actions → Build & Publish GaraPro Windows .exe → Run workflow** ngay trên web GitHub để máy chủ GitHub tự đóng gói file `.exe` mới lên Releases.
3. Trên máy tính tại Gara: vào mục **Cài đặt Gara & Mẫu in → Tab 4. Sao lưu & Cập nhật từ xa (GitHub)** → bấm **Kiểm tra bản cập nhật** → bấm **Tải về & Tự động nâng cấp ngay** (dữ liệu SQLite của Gara được giữ nguyên 100%).

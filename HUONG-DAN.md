# ScreenRec – Hướng dẫn

## 1. Tạo file cài đặt (làm 1 lần)

Mở thư mục `screenrec`, gõ `powershell` vào thanh địa chỉ rồi Enter, chạy lần lượt:

```
npm.cmd install
npm.cmd run dist
```

- Lệnh đầu tải Electron + ffmpeg (khoảng 200MB, mất vài phút).
- Lệnh sau tạo file cài đặt: `dist\ScreenRec Setup 1.0.0.exe`.
- Muốn chạy thử trước khi đóng gói: `npm.cmd start`.

## 2. Cài đặt

Mở `ScreenRec Setup 1.0.0.exe` → Next → Install.
Nếu Windows hiện "Windows protected your PC": bấm **More info → Run anyway** (do app chưa có chữ ký số).

## 3. Sử dụng

| Việc | Cách làm |
|---|---|
| Quay màn hình / dừng | Nút **Bắt đầu quay** hoặc `Ctrl + Shift + R` |
| Tạm dừng / huỷ | Thanh điều khiển nổi ở cạnh trên màn hình |
| Chụp một vùng | Nút **Chụp vùng** hoặc `Ctrl + Shift + S` |
| Chụp toàn màn hình | Nút **Toàn màn hình** |
| Mở file đã lưu | Danh sách **Gần đây** hoặc nút thư mục |

- File lưu mặc định ở `Videos\ScreenRec` (đổi trong ⚙ Cài đặt).
- Ảnh chụp tự copy vào clipboard, dán thẳng vào Jira / Slack / Zalo.
- Bật **Xuất thêm file MP3** trong Cài đặt để có thêm file âm thanh riêng.
- Bấm ✕ trên cửa sổ app chỉ ẩn xuống khay hệ thống (góc phải taskbar); phím tắt vẫn hoạt động. Thoát hẳn: chuột phải icon ở khay → **Thoát**.

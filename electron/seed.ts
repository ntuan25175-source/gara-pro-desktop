import { scalar } from './db';
import * as S from './services';

function daysAgo(n: number, hour = 9) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { date: iso, stamp: `${iso} ${String(hour).padStart(2, '0')}:00:00` };
}

export function seedLaborCatalogIfEmpty() {
  if (scalar('SELECT COUNT(*) FROM labor_services') > 0) return;
  if (S.getSetting('labor_catalog_seeded', false)) return;

  const defaultLabor = [
    { code: 'NC-BD01', name: 'Công thay dầu máy & lọc dầu động cơ', category: 'Bảo dưỡng định kỳ', unit: 'Lần', price: 150000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '' },
    { code: 'NC-BD02', name: 'Công bảo dưỡng định kỳ cấp nhỏ (5.000 - 10.000 km)', category: 'Bảo dưỡng định kỳ', unit: 'Xe', price: 300000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '01 tháng / 1.000 km' },
    { code: 'NC-BD03', name: 'Công bảo dưỡng định kỳ cấp trung bình (20.000 km)', category: 'Bảo dưỡng định kỳ', unit: 'Xe', price: 550000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '03 tháng / 3.000 km' },
    { code: 'NC-BD04', name: 'Công bảo dưỡng lớn toàn bộ cấp 40.000 / 80.000 km', category: 'Bảo dưỡng định kỳ', unit: 'Xe', price: 1200000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '03 tháng / 5.000 km' },
    { code: 'NC-MG01', name: 'Công vệ sinh họng ga, cổ hút & súc rửa kim phun', category: 'Máy - Gầm', unit: 'Xe', price: 450000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '03 tháng' },
    { code: 'NC-MG02', name: 'Công thay nước làm mát & súc rửa két nước', category: 'Máy - Gầm', unit: 'Lần', price: 250000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '' },
    { code: 'NC-MG03', name: 'Công thay bộ côn / ly hợp', category: 'Máy - Gầm', unit: 'Bộ', price: 1500000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '06 tháng / 10.000 km' },
    { code: 'NC-PL01', name: 'Công bảo dưỡng phanh 4 bánh & thay má phanh', category: 'Phanh - Lái - Treo', unit: 'Xe', price: 350000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '03 tháng' },
    { code: 'NC-PL02', name: 'Công thay giảm xóc / cao su càng A / rotuyn', category: 'Phanh - Lái - Treo', unit: 'Bên', price: 350000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '03 tháng' },
    { code: 'NC-PL03', name: 'Công cân chỉnh độ chụm thước lái 3D & cân bằng động', category: 'Lốp - Cân chỉnh', unit: 'Xe', price: 450000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '01 tháng' },
    { code: 'NC-DD01', name: 'Công chẩn đoán lỗi điện - hộp ECU bằng máy chuyên dụng', category: 'Điện - Điều hòa', unit: 'Lần', price: 250000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '' },
    { code: 'NC-DD02', name: 'Công bảo dưỡng điều hòa, vệ sinh dàn lạnh & nạp gas', category: 'Điện - Điều hòa', unit: 'Xe', price: 650000, vat_rate: 8, commission_type: 'percent', commission_value: 30, warranty: '03 tháng' },
    { code: 'NC-DS01', name: 'Công gò sơn dặm cản trước / cản sau', category: 'Đồng - Sơn', unit: 'Cản', price: 900000, vat_rate: 8, commission_type: 'percent', commission_value: 35, warranty: '06 tháng màu sơn' },
    { code: 'NC-DS02', name: 'Công gò sơn cánh cửa / tai xe', category: 'Đồng - Sơn', unit: 'Chi tiết', price: 1000000, vat_rate: 8, commission_type: 'percent', commission_value: 35, warranty: '06 tháng màu sơn' },
    { code: 'NC-DS03', name: 'Công đánh bóng hiệu chỉnh bề mặt sơn toàn xe', category: 'Đồng - Sơn', unit: 'Xe', price: 1400000, vat_rate: 8, commission_type: 'percent', commission_value: 35, warranty: '' }
  ];

  for (const item of defaultLabor) {
    S.saveLaborService(item);
  }
  S.setSetting('labor_catalog_seeded', true);
}

/** Seed demo data on first run so the user can explore immediately */
export function seedIfEmpty() {
  seedLaborCatalogIfEmpty();
  if (scalar('SELECT COUNT(*) FROM customers') > 0) return;
  if (S.getSetting('seeded', false)) return;

  // Technicians
  const t1 = S.saveTechnician({ name: 'Nguyễn Văn Hùng', phone: '0912 111 222', specialty: 'Thợ máy - Gầm', default_commission_pct: 30 });
  const t2 = S.saveTechnician({ name: 'Trần Quốc Tuấn', phone: '0913 222 333', specialty: 'Thợ điện - Điều hòa', default_commission_pct: 30 });
  const t3 = S.saveTechnician({ name: 'Lê Minh Đức', phone: '0914 333 444', specialty: 'Thợ đồng sơn', default_commission_pct: 35 });

  // Suppliers
  const s1 = S.saveSupplier({
    name: 'Công ty TNHH Phụ tùng Ô tô Thành Phát',
    supplier_type: 'parts',
    phone: '024 3999 8888',
    tax_code: '0101234567',
    address: 'Số 12 Phố Huế, Hai Bà Trưng, Hà Nội',
    contact_person: 'Anh Thành',
    bank_info: 'Vietcombank 0011 0022 3344'
  });
  const s2 = S.saveSupplier({
    name: 'Đại lý Dầu nhớt Castrol Minh Long',
    supplier_type: 'parts',
    phone: '0988 456 789',
    tax_code: '0107654321',
    address: 'KCN Ngọc Hồi, Thanh Trì, Hà Nội'
  });
  const s3 = S.saveSupplier({
    name: 'Xưởng Cơ khí Tiện Láng Đĩa Hoàng Gia',
    supplier_type: 'outsource',
    phone: '0977 123 456',
    address: 'Ngõ 68 Cầu Giấy, Hà Nội',
    contact_person: 'Chú Hoàng'
  });

  // Inventory catalog
  const parts = [
    { sku: 'NHOT-5W30', name: 'Dầu nhớt Castrol Magnatec 5W-30', category: 'Dầu nhớt - Hóa chất', unit: 'Lít', purchase_unit: 'Phuy', conversion_rate: 200, min_stock: 40, sell_price: 180000, vat_rate: 10, location: 'Kệ A1' },
    { sku: 'LOC-NHOT-TOY', name: 'Lọc nhớt Toyota Vios/Innova 90915-YZZE1', category: 'Lọc các loại', unit: 'Cái', min_stock: 10, sell_price: 120000, vat_rate: 8, location: 'Kệ B1', compatible_models: 'Vios, Innova, Yaris' },
    { sku: 'LOC-GIO-TOY', name: 'Lọc gió động cơ Toyota Vios 17801-0M020', category: 'Lọc các loại', unit: 'Cái', min_stock: 5, sell_price: 250000, vat_rate: 8, location: 'Kệ B1' },
    { sku: 'LOC-DH-HYU', name: 'Lọc gió điều hòa Hyundai Accent', category: 'Lọc các loại', unit: 'Cái', min_stock: 5, sell_price: 220000, vat_rate: 8, location: 'Kệ B2' },
    { sku: 'MAPHANH-TR-VIOS', name: 'Má phanh trước Toyota Vios (bộ)', category: 'Phanh - Gầm', unit: 'Bộ', min_stock: 4, sell_price: 850000, vat_rate: 8, location: 'Kệ C1' },
    { sku: 'BUGI-NGK-IRI', name: 'Bugi NGK Iridium ILKAR7B11', category: 'Điện - Đánh lửa', unit: 'Cái', min_stock: 8, sell_price: 320000, vat_rate: 8, location: 'Kệ D1' },
    { sku: 'NUOCMAT-TOY', name: 'Nước làm mát Toyota Super Long Life', category: 'Dầu nhớt - Hóa chất', unit: 'Lít', purchase_unit: 'Thùng', conversion_rate: 12, min_stock: 12, sell_price: 140000, vat_rate: 10, location: 'Kệ A2' },
    { sku: 'GAS-R134A', name: 'Gas điều hòa R134a', category: 'Điện lạnh', unit: 'Kg', purchase_unit: 'Bình', conversion_rate: 13.6, min_stock: 5, sell_price: 350000, vat_rate: 10, location: 'Kho phụ' },
    { sku: 'ACQUY-GS-60', name: 'Ắc quy GS 60Ah MF', category: 'Điện - Đánh lửa', unit: 'Bình', min_stock: 2, sell_price: 1850000, vat_rate: 8, location: 'Kệ E1' },
    { sku: 'GATMUA-BOSCH', name: 'Gạt mưa Bosch Aerotwin (cặp)', category: 'Phụ kiện', unit: 'Cặp', min_stock: 4, sell_price: 450000, vat_rate: 8, location: 'Kệ F1' }
  ];
  const partIds: Record<string, number> = {};
  for (const p of parts) partIds[p.sku] = S.saveInventoryItem(p);

  // Purchase receipts (past)
  const d40 = daysAgo(40);
  S.saveStockTransaction({
    tx_type: 'import_supplier',
    supplier_id: s2,
    supplier_invoice_no: 'HĐ 0001523',
    tx_date: d40.date,
    paid_amount: 20000000,
    payment_method: 'Chuyển khoản',
    notes: 'Nhập dầu nhớt đầu tháng',
    items: [
      { part_id: partIds['NHOT-5W30'], part_name: parts[0].name, input_unit: 'Phuy', conversion_rate: 200, input_qty: 1, unit_price: 22000000, vat_rate: 10 },
      { part_id: partIds['NUOCMAT-TOY'], part_name: parts[6].name, input_unit: 'Thùng', conversion_rate: 12, input_qty: 3, unit_price: 1080000, vat_rate: 10 }
    ]
  });
  const d35 = daysAgo(35);
  S.saveStockTransaction({
    tx_type: 'import_supplier',
    supplier_id: s1,
    supplier_invoice_no: 'PXK 2211',
    tx_date: d35.date,
    paid_amount: 5000000,
    payment_method: 'Tiền mặt',
    items: [
      { part_id: partIds['LOC-NHOT-TOY'], part_name: parts[1].name, input_unit: 'Cái', conversion_rate: 1, input_qty: 30, unit_price: 65000, vat_rate: 8 },
      { part_id: partIds['LOC-GIO-TOY'], part_name: parts[2].name, input_unit: 'Cái', conversion_rate: 1, input_qty: 10, unit_price: 140000, vat_rate: 8 },
      { part_id: partIds['LOC-DH-HYU'], part_name: parts[3].name, input_unit: 'Cái', conversion_rate: 1, input_qty: 8, unit_price: 110000, vat_rate: 8 },
      { part_id: partIds['MAPHANH-TR-VIOS'], part_name: parts[4].name, input_unit: 'Bộ', conversion_rate: 1, input_qty: 6, unit_price: 520000, vat_rate: 8 },
      { part_id: partIds['BUGI-NGK-IRI'], part_name: parts[5].name, input_unit: 'Cái', conversion_rate: 1, input_qty: 16, unit_price: 190000, vat_rate: 8 },
      { part_id: partIds['GAS-R134A'], part_name: parts[7].name, input_unit: 'Bình', conversion_rate: 13.6, input_qty: 1, unit_price: 2600000, vat_rate: 10 },
      { part_id: partIds['ACQUY-GS-60'], part_name: parts[8].name, input_unit: 'Bình', conversion_rate: 1, input_qty: 3, unit_price: 1350000, vat_rate: 8 },
      { part_id: partIds['GATMUA-BOSCH'], part_name: parts[9].name, input_unit: 'Cặp', conversion_rate: 1, input_qty: 6, unit_price: 260000, vat_rate: 8 }
    ]
  });

  // Customers & vehicles
  const c1 = S.saveCustomer({ name: 'Anh Nguyễn Văn An', phone: '0903 123 456', address: 'Số 5 Láng Hạ, Đống Đa, Hà Nội' });
  const v1 = S.saveVehicle({ customer_id: c1, plate: '30H-123.45', brand: 'Toyota', model: 'Vios 1.5G', year: '2020', color: 'Trắng', vin: 'MR2B29F30L1234567', engine_no: '2NR-1234567', last_odo: 45000 });
  const c2 = S.saveCustomer({
    name: 'Công ty CP Vận tải Du lịch Hà Thành',
    type: 'company',
    phone: '024 3777 6666',
    tax_code: '0109998887',
    address: 'Tầng 3, Tòa nhà Sông Đà, Mỹ Đình, Hà Nội',
    email: 'ketoan@hathanh.vn'
  });
  const v2 = S.saveVehicle({ customer_id: c2, plate: '29B-456.78', brand: 'Hyundai', model: 'Accent 1.4AT', year: '2021', color: 'Bạc', last_odo: 88000 });
  const v3 = S.saveVehicle({ customer_id: c2, plate: '29B-456.79', brand: 'Toyota', model: 'Innova 2.0E', year: '2019', color: 'Xám', last_odo: 132000 });
  const c3 = S.saveCustomer({ name: 'Chị Trần Thu Hà', phone: '0987 654 321', address: 'Khu đô thị Times City, Hà Nội' });
  const v4 = S.saveVehicle({ customer_id: c3, plate: '30K-888.99', brand: 'Mazda', model: 'CX-5 2.0', year: '2022', color: 'Đỏ', last_odo: 25000 });

  const labor = (name: string, price: number, techId: number, pct = 30, warranty = '') => ({
    item_type: 'labor', name, unit: 'Lần', qty: 1, unit_price: price, vat_rate: 8, technician_id: techId,
    commission_type: 'percent', commission_value: pct, warranty
  });
  const part = (sku: string, qty: number, warranty = '') => {
    const p = parts.find((x) => x.sku === sku)!;
    return { item_type: 'part', part_id: partIds[sku], name: p.name, unit: p.unit, qty, unit_price: p.sell_price, vat_rate: p.vat_rate, warranty };
  };

  // RO 1: completed, fully paid (25 days ago)
  const d25 = daysAgo(25, 8);
  const ro1 = S.saveRepairOrder({
    customer_id: c1, vehicle_id: v1, advisor_name: 'Phạm Thị Lan', lead_tech_id: t1, odo_in: 45200, fuel_level: '1/2',
    vehicle_condition: 'Xước nhẹ cản sau', customer_request: 'Bảo dưỡng cấp 40.000km, kiểm tra phanh kêu',
    diagnosis: 'Má phanh trước mòn 80%', received_at: d25.stamp, promised_at: d25.date + 'T17:00', status: 'repairing',
    items: [
      part('NHOT-5W30', 4.2), part('LOC-NHOT-TOY', 1), part('LOC-GIO-TOY', 1), part('MAPHANH-TR-VIOS', 1, '6 tháng / 10.000 km'),
      labor('Công bảo dưỡng cấp 40.000km', 450000, t1),
      labor('Công thay má phanh trước', 200000, t1, 30, '3 tháng'),
      { item_type: 'outsource', name: 'Láng đĩa phanh trước (2 đĩa)', unit: 'Bộ', qty: 1, cost_price: 200000, unit_price: 400000, vat_rate: 8, outsource_supplier_id: s3, warranty: '' }
    ]
  });
  S.settleRepairOrder({ id: ro1, completed_at: daysAgo(25, 16).stamp, pay_amount: 0, old_parts_action: 'returned_to_customer' });
  const r1 = S.getRepairOrder(ro1);
  S.receiveCustomerPayment({ customer_id: c1, amount: r1.total_amount, repair_order_ids: [ro1], payment_method: 'Chuyển khoản', voucher_date: daysAgo(25).date });

  // RO 2: company, completed, unpaid (debt) 12 days ago
  const d12 = daysAgo(12, 9);
  const ro2 = S.saveRepairOrder({
    customer_id: c2, vehicle_id: v2, advisor_name: 'Phạm Thị Lan', lead_tech_id: t2, odo_in: 88500, fuel_level: '1/4',
    customer_request: 'Điều hòa không mát, thay ắc quy', received_at: d12.stamp, promised_at: d12.date + 'T18:00', status: 'repairing',
    items: [
      part('ACQUY-GS-60', 1, '12 tháng'), part('GAS-R134A', 0.8), part('LOC-DH-HYU', 1),
      labor('Công kiểm tra, vệ sinh dàn lạnh, nạp gas điều hòa', 600000, t2, 30, '3 tháng'),
      labor('Công thay ắc quy', 50000, t2)
    ]
  });
  S.settleRepairOrder({ id: ro2, completed_at: daysAgo(11, 15).stamp, pay_amount: 0, old_parts_action: 'kept_at_garage' });

  // RO 3: company car 2, completed, partial payment 5 days ago
  const d5 = daysAgo(5, 10);
  const ro3 = S.saveRepairOrder({
    customer_id: c2, vehicle_id: v3, advisor_name: 'Phạm Thị Lan', lead_tech_id: t1, odo_in: 132500,
    customer_request: 'Bảo dưỡng định kỳ, thay bugi, gạt mưa', received_at: d5.stamp, status: 'repairing',
    items: [
      part('NHOT-5W30', 6), part('LOC-NHOT-TOY', 1), part('BUGI-NGK-IRI', 4, '12 tháng / 20.000 km'), part('GATMUA-BOSCH', 1),
      labor('Công bảo dưỡng định kỳ', 400000, t1), labor('Công thay bugi', 150000, t1)
    ]
  });
  S.settleRepairOrder({ id: ro3, completed_at: daysAgo(4, 16).stamp, pay_amount: 2000000, payment_method: 'Tiền mặt', old_parts_action: 'returned_to_customer' });

  // RO 4: in progress (repairing)
  const d1 = daysAgo(1, 14);
  S.saveRepairOrder({
    customer_id: c3, vehicle_id: v4, advisor_name: 'Phạm Thị Lan', lead_tech_id: t3, odo_in: 25300, fuel_level: '3/4',
    vehicle_condition: 'Móp cửa sau bên phải', customer_request: 'Gò sơn cửa sau phải, đánh bóng toàn xe',
    received_at: d1.stamp, promised_at: daysAgo(-2).date + 'T17:00', status: 'repairing',
    items: [
      labor('Gò, bả, sơn cửa sau phải (sơn 2K)', 1800000, t3, 0, 'Bảo hành sơn 12 tháng'),
      labor('Đánh bóng, phục hồi sơn toàn xe', 1200000, t3, 35)
    ]
  });

  // RO 5: newly received (waiting quote)
  S.saveRepairOrder({
    customer_name: 'Anh Lê Hoàng Nam', customer_phone: '0934 567 890', plate: '30G-246.80', brand: 'Kia', model: 'Seltos 1.4 Turbo',
    year: '2023', odo_in: 15000, fuel_level: '1/2', customer_request: 'Xe rung vô lăng khi chạy tốc độ cao',
    advisor_name: 'Phạm Thị Lan', received_at: daysAgo(0, 8).stamp, promised_at: daysAgo(0).date + 'T17:00', status: 'received', items: []
  });

  // Supplier payment
  S.createVoucher({ voucher_type: 'supplier_payment', supplier_id: s1, amount: 3000000, payment_method: 'Chuyển khoản', voucher_date: daysAgo(10).date, notes: 'Trả bớt nợ phiếu nhập' });

  S.setSetting('seeded', true);
}

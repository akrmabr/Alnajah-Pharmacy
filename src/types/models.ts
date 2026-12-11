/** Reconstructed model contracts from the recovered application source.
 * Fields are intentionally permissive until the original schema can be recovered.
 */
export type Role = 'OWNER' | 'ADMIN' | 'PHARMACIST' | 'CASHIER' | 'INVENTORY' | 'ACCOUNTANT' | 'VIEWER';
export type PaymentMethod = 'Cash' | 'Card' | 'Bank' | 'Credit' | string;
export type LicenseStatus = 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'REVOKED' | string;
export interface BaseRow { id: string; pharmacy_id: string; created_at: string; updated_at: string; [key: string]: any }
export interface User extends BaseRow { name: string; email: string; username: string; password_hash: string; role: Role; active: boolean; last_login?: string }
export interface Product extends BaseRow { arabic_name: string; english_name?: string; generic_name?: string; barcode?: string; alternative_barcode?: string; sku?: string; manufacturer?: string; active: boolean; tax: number; reorder_level: number; purchase_price: number; selling_price: number }
export interface Batch extends BaseRow { product_id: string; batch_number: string; quantity: number; initial_quantity: number; purchase_price: number; selling_price: number; expiry_date?: string; manufacture_date?: string; supplier_id?: string }
export interface Customer extends BaseRow { name: string; phone?: string; address?: string; email?: string; notes?: string; balance: number; credit_limit?: number }
export interface Supplier extends BaseRow { name: string; phone?: string; address?: string; email?: string; company?: string; notes?: string; balance: number; credit_limit?: number }
export interface Sale extends BaseRow { invoice_no: string; customer_id?: string; subtotal: number; discount: number; tax: number; total: number; paid: number; remaining: number; payment_method: PaymentMethod; cashier_id: string; profit: number; status: string }
export interface SaleItem extends BaseRow { sale_id: string; product_id: string; batch_id: string; quantity: number; unit_price: number; discount: number; tax: number; line_total: number; cost: number; profit: number }
export interface Purchase extends BaseRow { invoice_no: string; date: string; supplier_id?: string; subtotal: number; discount: number; tax: number; total: number; paid: number; remaining: number; status: string }
export interface PurchaseItem extends BaseRow { purchase_id: string; product_id: string; batch_id: string; quantity: number; purchase_price: number; selling_price: number; discount: number; tax: number; line_total: number }
export interface Expense extends BaseRow { date: string; category: string; amount: number; description?: string }
export interface Payment extends BaseRow { party_type: 'customer' | 'supplier'; party_id: string; amount: number; date: string; method: PaymentMethod; notes?: string }
export interface Return extends BaseRow { type: string; source_id: string; product_id?: string; batch_id?: string; quantity?: number; amount?: number; reason?: string; user_id?: string }
export interface StockMovement extends BaseRow { product_id: string; batch_id: string; type: 'purchase' | 'sale' | 'return' | 'adjustment' | string; quantity: number; before_qty: number; after_qty: number; reference_id?: string; user_id: string; notes?: string }
export interface Settings extends BaseRow { pharmacy_name: string; currency: string; currency_symbol: string; invoice_footer?: string; default_paper?: string; tax_rate: number; offline_grace_days: number; session_timeout_minutes: number; logo?: string }
export interface AuditLog extends BaseRow { timestamp: string; action: string; entity: string; entity_id?: string; user_id?: string; details?: any }
export interface LicenseCache { license_key: string; device_id: string; license_type: 'ANNUAL' | 'LIFETIME' | string; expires_at: string | null; last_validation: string; last_seen?: string; grace_days: number; status: LicenseStatus; signature: string; pharmacy_name?: string; owner_name?: string; owner_email?: string; [key: string]: any }

export interface Stocktake extends BaseRow { period_type: 'DAY' | 'MONTH' | 'YEAR'; period_value: string; status: 'DRAFT' | 'APPLIED'; applied_at?: string; user_id: string }
export interface StocktakeItem extends BaseRow { stocktake_id: string; product_id: string; batch_id: string; system_quantity: number; counted_quantity: number | null; difference: number }

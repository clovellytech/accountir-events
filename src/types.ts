export type AccountirEventType =
  | "sale"
  | "refund"
  | "purchase_order"
  | "goods_received"
  | "inventory_adjustment"
  | "liability_adjustment"
  | "event_voided"

// -- Sale --

/** What a sale or refund line is, when it isn't ordinary merchandise or
 *  service. A string union so later kinds can be added without a shape change. */
export type SaleItemKind = "gift_card"

export interface SaleItem {
  name: string
  qty: number
  unit_price_cents: number
  unit_cost_cents: number
  /** What the line is, when it isn't ordinary merchandise or service.
   *  `gift_card`: selling (or, on a refund, refunding) a gift card. Its price is
   *  money held for the cardholder, not revenue, and it carries no cost or tax. */
  kind?: SaleItemKind
}

/** How money moves in/out for a sale or refund. `zelle` is a transfer straight
 *  to the business's bank; `financing` is paid by the customer's lender, who
 *  settles with the business later; `exchange` is credit from a returned item —
 *  the refund of the old sale pays into it and the new sale draws it out.
 *  `gift_card` is paying with a gift card the business sold, which spends down
 *  what it owes the cardholder; `store_credit` is credit the business holds for
 *  a customer — a refund can be returned into it, and a sale can draw it out. */
export type PaymentMethod =
  | "cash"
  | "square"
  | "stripe"
  | "zelle"
  | "financing"
  | "exchange"
  | "gift_card"
  | "store_credit"

/** One tender in a split-tender transaction (e.g. a Stripe deposit followed by
 *  the balance on Square in store). */
export interface Payment {
  method: PaymentMethod
  amount_cents: number
}

export interface SaleEvent {
  date: string
  reference?: string
  memo?: string
  items: SaleItem[]
  /**
   * Split tender: one entry per payment method used. Must sum to revenue + tax.
   * Preferred over the legacy single `payment_method`. Provide one or the other.
   */
  payments?: Payment[]
  /** @deprecated Legacy single method. Use `payments` for split tender. */
  payment_method?: PaymentMethod
  tax_collected_cents?: number
}

// -- Refund / Return (the reverse of a sale) --

/**
 * A refund or return. Books the returned revenue against the `refunds`
 * contra-revenue account (so it subtracts from income), returns the money via
 * the payment method, reverses sales tax, and — when `restock` is set and the
 * returned items carry a unit cost — puts the items back into inventory and
 * reverses COGS.
 */
export interface RefundEvent {
  date: string
  reference?: string
  memo?: string
  items: SaleItem[]
  /** Split tender: how the refund is returned across methods. Must sum to
   *  revenue + tax. Preferred over the legacy single `payment_method`. */
  payments?: Payment[]
  /** @deprecated Legacy single method. Use `payments` for split tender. */
  payment_method?: PaymentMethod
  tax_refunded_cents?: number
  /** Whether returned items go back into inventory. Defaults to true. */
  restock?: boolean
}

// -- Purchase Order (commitment — no journal entry) --

export interface PurchaseItem {
  name: string
  qty: number
  unit_cost_cents: number
}

/**
 * A purchase order placed with a vendor. This is a commitment to buy —
 * no journal entry is created until goods are received.
 *
 * @deprecated If your old code sends `purchase_order` with a `payment` field,
 * accountir will treat it as a legacy goods-received event for backwards compatibility.
 * New integrations should emit `goods_received` when inventory arrives.
 */
export interface PurchaseOrderEvent {
  date: string
  reference?: string
  memo?: string
  supplier?: string
  items: PurchaseItem[]
  expected_delivery_date?: string
  /** @deprecated Use `goods_received` event type instead. Kept for backwards compatibility. */
  payment?: "cash" | "on_credit"
}

// -- Goods Received (inventory arrives — creates journal entry + AP bill) --

/**
 * Goods received from a vendor. Creates a journal entry (DR inventory / CR AP)
 * and an accounts payable bill that tracks payment status and due date.
 */
export interface GoodsReceivedEvent {
  date: string
  reference?: string
  memo?: string
  supplier?: string
  items: PurchaseItem[]
  /** Reference to the original purchase order, if any */
  purchase_order_reference?: string
  /** Payment terms: "net30", "net60", "net90", "due-on-receipt", or number of days */
  payment_terms?: string
}

// -- Inventory Adjustment --

export interface AdjustmentItem {
  name: string
  qty_delta: number
  unit_cost_cents: number
  reason?: string
}

export interface InventoryAdjustmentEvent {
  date: string
  reference?: string
  memo?: string
  items: AdjustmentItem[]
}

// -- Liability Adjustment --

/** A balance the business holds for customers. */
export type Liability = "gift_card" | "store_credit"

/** Why a balance moved outside a sale or refund.
 *  `adjustment`: a manager's correction. `referral`: a reward credited for
 *  referring a friend (negative when it is taken back). `void`: a gift card
 *  cancelled outside a refund, for example one that turned out to be fraud. */
export type LiabilityAdjustmentReason = "adjustment" | "referral" | "void"

/**
 * A gift card or store credit balance that changed with no sale or refund
 * behind it. Sales and refunds already move these balances; this covers
 * everything else, so the books keep agreeing with what customers hold.
 */
export interface LiabilityAdjustmentEvent {
  date: string
  reference?: string
  memo?: string
  liability: Liability
  /** Signed: positive raises what the business owes, negative lowers it. */
  amount_cents: number
  reason: LiabilityAdjustmentReason
}

/**
 * Undo events sent earlier: the thing they recorded was cancelled at the
 * source (a stock receipt voided, say). Name the events by their `id`; the
 * consumer reverses whatever each one booked. Events it never booked, or
 * already reversed, are passed over, so sending this twice is harmless.
 */
export interface EventVoidedEvent {
  date: string
  reference?: string
  memo?: string
  /** The `id`s of the events to undo, as they were served. */
  event_ids: string[]
  /** Why, in words, for the books' audit trail. */
  reason?: string
}

// -- Event data union --

export type AccountirEventData =
  | SaleEvent
  | RefundEvent
  | PurchaseOrderEvent
  | GoodsReceivedEvent
  | InventoryAdjustmentEvent
  | LiabilityAdjustmentEvent
  | EventVoidedEvent

// -- Stored event envelope --

export interface AccountirEvent<
  T extends AccountirEventData = AccountirEventData,
> {
  id: string
  type: AccountirEventType
  data: T
  timestamp: string
}

// -- API response --

export interface EventsResponse {
  events: AccountirEvent[]
  cursor: string | null
  has_more: boolean
}

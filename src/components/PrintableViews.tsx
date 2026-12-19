import {
  formatDate,
  formatReceiptDateTime,
  type ProfitReport,
  type PurchaseOrder,
  type Receipt,
} from '../lib/pharmacyStore';

export type PrintTarget =
  | { kind: 'receipt'; receipt: Receipt }
  | { kind: 'report'; report: ProfitReport; periodLabel: string }
  | { kind: 'po'; po: PurchaseOrder }
  | null;

export function PrintableViews({
  target,
  pharmacyName,
  phone,
  address,
  money,
}: {
  target: PrintTarget;
  pharmacyName: string;
  phone: string;
  address: string;
  money: (value: number) => string;
}) {
  if (!target) return null;

  if (target.kind === 'receipt') {
    const r = target.receipt;
    return (
      <div className="hidden print:block p-6 bg-white text-[#17211F] max-w-[420px] mx-auto font-sans">
        <div className="text-center border-b border-dashed border-[#8A9592] pb-3 mb-3">
          <h1 className="text-[20px] font-bold">{pharmacyName}</h1>
          {address ? <p className="text-[12px] text-[#5E6B68]">{address}</p> : null}
          {phone ? <p className="text-[12px] text-[#5E6B68]">{phone}</p> : null}
        </div>

        <div className="flex justify-between text-[12px] mb-1">
          <span>Receipt</span>
          <span className="font-bold">{r.receipt_no}</span>
        </div>
        <div className="flex justify-between text-[12px] mb-1">
          <span>Date</span>
          <span>{formatReceiptDateTime(r.sold_at)}</span>
        </div>
        <div className="flex justify-between text-[12px] mb-3">
          <span>Payment</span>
          <span>
            {r.payment_method}
            {r.customer_name ? ` (${r.customer_name})` : ''}
          </span>
        </div>

        {r.refunded ? (
          <div className="text-center border border-[#B42318] text-[#B42318] font-bold text-[12px] py-1 mb-3">
            REFUNDED{r.refund_reason ? ` — ${r.refund_reason}` : ''}
          </div>
        ) : null}

        <table className="w-full text-[12px] border-t border-b border-dashed border-[#8A9592] py-2 mb-3">
          <thead>
            <tr className="border-b border-[#E2E6E4] text-left">
              <th className="py-1.5 font-bold">Item</th>
              <th className="py-1.5 font-bold text-center">Qty</th>
              <th className="py-1.5 font-bold text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((it, idx) => (
              <tr key={`${it.name}-${idx}`}>
                <td className="py-1">
                  <div>{it.name}</div>
                  <div className="text-[11px] text-[#5E6B68]">
                    @ {money(it.unit_price)}
                  </div>
                </td>
                <td className="py-1 text-center align-top">{it.quantity}</td>
                <td className="py-1 text-right align-top font-semibold">
                  {money(it.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-col gap-1 text-[13px] mb-4">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{money(r.subtotal)}</span>
          </div>
          {r.discount > 0 ? (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-{money(r.discount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between font-bold text-[15px] border-t border-[#17211F] pt-1.5 mt-1">
            <span>Total</span>
            <span>{money(r.total)}</span>
          </div>
        </div>

        {r.note ? (
          <p className="text-[11.5px] text-[#5E6B68] mb-3">Note: {r.note}</p>
        ) : null}

        <p className="text-center text-[12px] text-[#5E6B68] border-t border-dashed border-[#8A9592] pt-3">
          Thank you for your patronage.
        </p>
      </div>
    );
  }

  if (target.kind === 'po') {
    const { po } = target;
    return (
      <div className="hidden print:block p-8 bg-white text-[#17211F] max-w-[720px] mx-auto font-sans">
        <div className="border-b-2 border-[#0E6B5C] pb-3 mb-5 flex justify-between items-end">
          <div>
            <h1 className="text-[22px] font-bold">{pharmacyName}</h1>
            <p className="text-[13px] text-[#5E6B68]">Purchase Order — {po.po_no}</p>
          </div>
          <div className="text-right text-[12px] text-[#5E6B68]">
            {address ? <div>{address}</div> : null}
            {phone ? <div>{phone}</div> : null}
            <div>Created {formatDate(po.created_at.slice(0, 10))}</div>
          </div>
        </div>

        <div className="flex justify-between text-[13px] mb-5">
          <div>
            <span className="text-[#5E6B68]">Supplier: </span>
            <strong>{po.supplier}</strong>
          </div>
          <div>
            <span className="text-[#5E6B68]">Status: </span>
            <strong className="uppercase">{po.status}</strong>
          </div>
        </div>

        <table className="w-full text-[13px] border-collapse mb-6">
          <thead>
            <tr className="border-b border-[#E2E6E4] text-left">
              <th className="py-2">Medicine</th>
              <th className="py-2 text-center">Order Qty</th>
              <th className="py-2 text-right">Est. Unit Cost</th>
              <th className="py-2 text-right">Line Total</th>
            </tr>
          </thead>
          <tbody>
            {po.items.map((it) => (
              <tr key={it.medicine_id} className="border-b border-[#F1F4F3]">
                <td className="py-2">{it.name}</td>
                <td className="py-2 text-center">{it.quantity}</td>
                <td className="py-2 text-right">{money(it.unit_cost)}</td>
                <td className="py-2 text-right font-semibold">
                  {money(it.quantity * it.unit_cost)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[#17211F]">
              <td colSpan={3} className="py-2 font-bold text-right">Estimated Total</td>
              <td className="py-2 font-bold text-right">{money(po.total_cost)}</td>
            </tr>
          </tfoot>
        </table>

        {po.note ? <p className="text-[12.5px] text-[#5E6B68]">Note: {po.note}</p> : null}
      </div>
    );
  }

  const { report, periodLabel } = target;
  return (
    <div className="hidden print:block p-8 bg-white text-[#17211F] max-w-[760px] mx-auto font-sans">
      <div className="border-b-2 border-[#0E6B5C] pb-3 mb-5 flex justify-between items-end">
        <div>
          <h1 className="text-[22px] font-bold">{pharmacyName}</h1>
          <p className="text-[13px] text-[#5E6B68]">Sales &amp; Profit Summary — {periodLabel}</p>
        </div>
        <div className="text-right text-[12px] text-[#5E6B68]">
          {address ? <div>{address}</div> : null}
          {phone ? <div>{phone}</div> : null}
          <div>Printed {new Date().toLocaleString()}</div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 mb-6">
        <div className="border border-[#E2E6E4] rounded p-3">
          <div className="text-[11px] text-[#5E6B68] font-bold">Revenue</div>
          <div className="text-[17px] font-bold">{money(report.revenue)}</div>
        </div>
        <div className="border border-[#E2E6E4] rounded p-3">
          <div className="text-[11px] text-[#5E6B68] font-bold">Cost of goods</div>
          <div className="text-[17px] font-bold">{money(report.cost)}</div>
        </div>
        <div className="border border-[#E2E6E4] rounded p-3">
          <div className="text-[11px] text-[#5E6B68] font-bold">Gross profit</div>
          <div className="text-[17px] font-bold">{money(report.profit)}</div>
        </div>
        <div className="border border-[#E2E6E4] rounded p-3">
          <div className="text-[11px] text-[#5E6B68] font-bold">Margin</div>
          <div className="text-[17px] font-bold">{report.margin.toFixed(1)}%</div>
        </div>
      </div>

      <div className="text-[12.5px] text-[#5E6B68] mb-5 flex gap-6">
        <span>Receipts: <strong className="text-[#17211F]">{report.receipt_count}</strong></span>
        <span>Units sold: <strong className="text-[#17211F]">{report.units_sold}</strong></span>
        <span>Discounts: <strong className="text-[#17211F]">{money(report.discounts)}</strong></span>
        <span>Refunds: <strong className="text-[#17211F]">{report.refund_count} ({money(report.refund_total)})</strong></span>
      </div>

      <h2 className="text-[14px] font-bold mb-2">Payment breakdown</h2>
      <table className="w-full text-[12.5px] mb-6 border-collapse">
        <thead>
          <tr className="border-b border-[#E2E6E4] text-left">
            <th className="py-1.5">Method</th>
            <th className="py-1.5 text-center">Receipts</th>
            <th className="py-1.5 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {report.by_payment.length === 0 ? (
            <tr><td colSpan={3} className="py-2 text-[#5E6B68]">No sales in this period</td></tr>
          ) : report.by_payment.map((p) => (
            <tr key={p.method} className="border-b border-[#F1F4F3]">
              <td className="py-1.5">{p.method}</td>
              <td className="py-1.5 text-center">{p.count}</td>
              <td className="py-1.5 text-right font-semibold">{money(p.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="text-[14px] font-bold mb-2">Top medicines by profit</h2>
      <table className="w-full text-[12.5px] border-collapse">
        <thead>
          <tr className="border-b border-[#E2E6E4] text-left">
            <th className="py-1.5">Medicine</th>
            <th className="py-1.5 text-center">Qty sold</th>
            <th className="py-1.5 text-right">Revenue</th>
            <th className="py-1.5 text-right">Profit</th>
          </tr>
        </thead>
        <tbody>
          {report.top_medicines.length === 0 ? (
            <tr><td colSpan={4} className="py-2 text-[#5E6B68]">No sales in this period</td></tr>
          ) : report.top_medicines.map((m) => (
            <tr key={m.name} className="border-b border-[#F1F4F3]">
              <td className="py-1.5">{m.name}</td>
              <td className="py-1.5 text-center">{m.quantity}</td>
              <td className="py-1.5 text-right">{money(m.revenue)}</td>
              <td className="py-1.5 text-right font-semibold">{money(m.profit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

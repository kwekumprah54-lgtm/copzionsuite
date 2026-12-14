import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

export interface CashBookAnalysisRow {
  id: string;
  dateDisplay: string;
  particulars: string;
  receiptNumber: string;
  total: number;
  cash: number;
  savings: number;
  tithes: number;
  missionsOffering: number;
  youth: number;
  women: number;
  children: number;
  evangelism: number;
  pemem: number;
  freewillOffering: number;
  localOffering: number;
}

export interface CashBookAnalysisSheetProps {
  assemblyName: string;
  monthLabel: string;
  year: number;
  reportTitle?: string;
  serialNo: string;
  bankName: string;
  bankAccountLabel: string;
  itemsMonthLabel: string;
  currency: string;
  openingDateDisplay: string;
  openingCash: number;
  openingSavings: number;
  rows: CashBookAnalysisRow[];
  financialSecretaryName?: string;
  presidingElderName?: string;
  minBodyRows?: number;
}

function formatAccountingNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) < 0.005) return '-';
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function AccountingCell({
  currency,
  amount,
  showZeroDash = false,
  bold = false,
}: {
  currency: string;
  amount: number;
  showZeroDash?: boolean;
  bold?: boolean;
}) {
  const isZero = Math.abs(amount) < 0.005;
  if (isZero && !showZeroDash) {
    return null;
  }
  return (
    <div
      className={`flex items-center justify-between gap-[0.35em] w-full tabular-nums whitespace-nowrap ${
        bold ? 'font-bold' : 'font-normal'
      }`}
    >
      <span className="shrink-0">{currency}</span>
      <span className="text-right shrink-0">{formatAccountingNumber(amount)}</span>
    </div>
  );
}

const BORDER_CELL = 'border border-black';

export function CashBookAnalysisSheet({
  assemblyName,
  monthLabel,
  year,
  reportTitle = 'INCOME',
  serialNo,
  bankName,
  bankAccountLabel,
  itemsMonthLabel,
  currency,
  openingDateDisplay,
  openingCash,
  openingSavings,
  rows,
  financialSecretaryName,
  presidingElderName,
  minBodyRows = 9,
}: CashBookAnalysisSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const openingTotal = openingCash + openingSavings;

  const totals = rows.reduce(
    (acc, row) => {
      acc.total += row.total;
      acc.cash += row.cash;
      acc.savings += row.savings;
      acc.tithes += row.tithes;
      acc.missionsOffering += row.missionsOffering;
      acc.youth += row.youth;
      acc.women += row.women;
      acc.children += row.children;
      acc.evangelism += row.evangelism;
      acc.pemem += row.pemem;
      acc.freewillOffering += row.freewillOffering;
      acc.localOffering += row.localOffering;
      return acc;
    },
    {
      total: openingTotal,
      cash: openingCash,
      savings: openingSavings,
      tithes: 0,
      missionsOffering: 0,
      youth: 0,
      women: 0,
      children: 0,
      evangelism: 0,
      pemem: 0,
      freewillOffering: 0,
      localOffering: 0,
    }
  );

  const blankRowsCount = Math.max(0, minBodyRows - (rows.length + 1));

  const fitTableToSheet = useCallback(() => {
    const sheet = sheetRef.current;
    const table = tableRef.current;
    if (!sheet || !table) return;

    const computed = window.getComputedStyle(sheet);
    const padX =
      (Number.parseFloat(computed.paddingLeft) || 0) +
      (Number.parseFloat(computed.paddingRight) || 0);
    const availableWidth = Math.max(320, sheet.clientWidth - padX);

    const baseFontSize = 9.5;
    let currentSize = baseFontSize;
    table.style.fontSize = `${currentSize}px`;

    const neededWidth = table.scrollWidth;
    if (neededWidth > availableWidth + 1) {
      currentSize = Math.max(
        5.0,
        Math.floor(((baseFontSize * availableWidth) / neededWidth) * 20) / 20
      );
      table.style.fontSize = `${currentSize}px`;

      let guard = 0;
      while (table.scrollWidth > availableWidth + 1 && currentSize > 5.0 && guard < 16) {
        currentSize = Math.max(5.0, Number((currentSize - 0.2).toFixed(2)));
        table.style.fontSize = `${currentSize}px`;
        guard += 1;
      }
    }
  }, []);

  useLayoutEffect(() => {
    fitTableToSheet();
  }, [
    fitTableToSheet,
    rows,
    openingCash,
    openingSavings,
    currency,
    bankName,
    bankAccountLabel,
    itemsMonthLabel,
    assemblyName,
    serialNo,
  ]);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;

    const ro = new ResizeObserver(() => fitTableToSheet());
    ro.observe(sheet);

    const handlePrintResize = () => fitTableToSheet();
    window.addEventListener('beforeprint', handlePrintResize);
    window.addEventListener('afterprint', handlePrintResize);

    return () => {
      ro.disconnect();
      window.removeEventListener('beforeprint', handlePrintResize);
      window.removeEventListener('afterprint', handlePrintResize);
    };
  }, [fitTableToSheet]);

  return (
    <div className="overflow-x-auto pb-2">
      <div
        ref={sheetRef}
        id="printable-cashbook-sheet"
        className="bg-white text-black mx-auto w-full min-w-[1040px] max-w-[1060px] print:max-w-none p-5 sm:p-7 print:p-0 print:min-w-0 rounded-xl print:rounded-none border border-slate-300 print:border-none shadow-sm print:shadow-none font-sans"
        style={{ color: '#000000', backgroundColor: '#ffffff' }}
      >
        {/* Top Centered Title */}
        <div className="text-center leading-tight mb-2">
          <div className="text-[14px] font-bold tracking-wide uppercase">
            THE CHURCH OF PENTECOST
          </div>
          <div className="text-[12px] font-bold tracking-wide uppercase mt-0.5">
            CASH BOOK ANALYSIS
          </div>
        </div>

        {/* Metadata Header Bar */}
        <div className="grid grid-cols-12 items-end gap-2 mb-1.5 text-black">
          <div className="col-span-3 flex items-baseline gap-3">
            <span className="text-[11px] font-semibold">Assembly:</span>
            <span className="text-[14px] font-bold uppercase tracking-wide">{assemblyName}</span>
          </div>
          <div className="col-span-6 flex items-baseline justify-center gap-6 sm:gap-10">
            <span className="text-[14px] font-bold uppercase tracking-wide">{monthLabel}</span>
            <span className="text-[14px] font-bold tabular-nums">{year}</span>
            <span className="text-[14px] font-bold uppercase tracking-wide">{reportTitle}</span>
          </div>
          <div className="col-span-3 flex items-baseline justify-end gap-2 text-right">
            <span className="text-[10px] font-bold uppercase whitespace-nowrap">SERIAL NO:</span>
            <span className="text-[10.5px] font-bold tabular-nums whitespace-nowrap">
              {serialNo}
            </span>
          </div>
        </div>

        {/* Exact 15-Column Auto-Fitting Spreadsheet Table */}
        <table
          ref={tableRef}
          className="w-full border-collapse table-auto leading-tight text-black"
          style={{ fontSize: '9.5px' }}
        >
          <colgroup>
            <col style={{ width: '6.8%' }} />
            <col style={{ width: '14.6%' }} />
            <col style={{ width: '6.6%' }} />
            <col style={{ width: '6.6%' }} />
            <col style={{ width: '5.8%' }} />
            <col style={{ width: '7.0%' }} />
            <col style={{ width: '6.6%' }} />
            <col style={{ width: '5.4%' }} />
            <col style={{ width: '5.6%' }} />
            <col style={{ width: '5.5%' }} />
            <col style={{ width: '5.8%' }} />
            <col style={{ width: '6.4%' }} />
            <col style={{ width: '5.4%' }} />
            <col style={{ width: '5.8%' }} />
            <col style={{ width: '6.1%' }} />
          </colgroup>

          <thead>
            {/* Header Row 1 */}
            <tr>
              <th
                rowSpan={3}
                className={`${BORDER_CELL} px-[0.42em] py-[0.55em] text-center font-bold uppercase align-middle whitespace-nowrap`}
              >
                DATE
              </th>
              <th
                rowSpan={3}
                className={`${BORDER_CELL} px-[0.55em] py-[0.55em] text-center font-bold uppercase align-middle min-w-[11.5em]`}
              >
                PARTICULARS
              </th>
              <th
                rowSpan={3}
                className={`${BORDER_CELL} px-[0.42em] py-[0.55em] text-center font-bold uppercase align-middle whitespace-nowrap`}
              >
                RECEIPT
                <br />
                NUMBER
              </th>
              <th
                rowSpan={3}
                className={`${BORDER_CELL} px-[0.42em] py-[0.55em] text-center font-bold uppercase align-middle whitespace-nowrap`}
              >
                TOTAL
              </th>
              <th
                rowSpan={3}
                className={`${BORDER_CELL} px-[0.42em] py-[0.55em] text-center font-bold uppercase align-middle whitespace-nowrap`}
              >
                CASH
              </th>
              <th
                rowSpan={2}
                className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase align-middle text-[0.84em] leading-[1.15]`}
              >
                {bankName}
              </th>
              <th
                colSpan={9}
                className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase text-[1.15em]`}
              >
                ITEMS
              </th>
            </tr>

            {/* Header Row 2 */}
            <tr>
              <th className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase whitespace-nowrap`}>
                TITHES
              </th>
              <th className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase whitespace-nowrap`}>
                M.O
              </th>
              <th
                colSpan={5}
                className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase whitespace-nowrap`}
              >
                MINISTRY FUND
              </th>
              <th
                rowSpan={2}
                className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase align-middle text-[0.89em] leading-[1.15] whitespace-nowrap`}
              >
                FREEWILL
                <br />
                OFFERING
              </th>
              <th
                rowSpan={2}
                className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase align-middle text-[0.89em] leading-[1.15]`}
              >
                LOCAL OFFERING
              </th>
            </tr>

            {/* Header Row 3 */}
            <tr>
              <th className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase text-[0.89em] whitespace-nowrap`}>
                {bankAccountLabel}
              </th>
              <th className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase text-[0.95em] whitespace-nowrap`}>
                {itemsMonthLabel}
              </th>
              <th className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold uppercase text-[0.95em] whitespace-nowrap`}>
                {itemsMonthLabel}
              </th>
              <th className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase text-[0.89em] whitespace-nowrap`}>
                YOUTH
              </th>
              <th className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase text-[0.89em] whitespace-nowrap`}>
                WOMEN
              </th>
              <th className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase text-[0.89em] whitespace-nowrap`}>
                CHILDREN
              </th>
              <th className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase text-[0.84em] whitespace-nowrap`}>
                EVANGELISM
              </th>
              <th className={`${BORDER_CELL} px-[0.38em] py-[0.42em] text-center font-bold uppercase text-[0.89em] whitespace-nowrap`}>
                PEMEM
              </th>
            </tr>
          </thead>

          <tbody>
            {/* B / F Sub-Header Row */}
            <tr className="h-[19px]">
              <td className={BORDER_CELL} />
              <td className={`${BORDER_CELL} text-center font-bold`}>B / F</td>
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
            </tr>

            {/* Opening Brought-Forward Row (1st of Month) */}
            <tr className="h-[26px]">
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center font-bold tabular-nums whitespace-nowrap`}>
                {openingDateDisplay}
              </td>
              <td className={`${BORDER_CELL} px-[0.55em] py-[0.42em]`} />
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.42em] text-center`} />
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.42em] whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={openingTotal} showZeroDash />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.42em] whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={openingCash} />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.42em] whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={openingSavings} showZeroDash />
              </td>
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
              <td className={BORDER_CELL} />
            </tr>

            {/* Transaction / Weekly Analysis Rows */}
            {rows.map((row) => (
              <tr key={row.id} className="min-h-[30px]">
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] text-center font-bold tabular-nums align-middle whitespace-nowrap`}>
                  {row.dateDisplay}
                </td>
                <td className={`${BORDER_CELL} px-[0.55em] py-[0.55em] text-left align-middle break-words min-w-[11.5em]`}>
                  {row.particulars}
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] text-center tabular-nums align-middle break-words`}>
                  {row.receiptNumber}
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.total} showZeroDash />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.cash} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.savings} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.tithes} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.missionsOffering} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.youth} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.women} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.children} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.evangelism} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.pemem} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.freewillOffering} />
                </td>
                <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                  <AccountingCell currency={currency} amount={row.localOffering} />
                </td>
              </tr>
            ))}

            {/* Blank Ruled Ledger Rows */}
            {Array.from({ length: blankRowsCount }).map((_, idx) => (
              <tr key={`blank_${idx}`} className="h-[26px]">
                <td className={BORDER_CELL}>&nbsp;</td>
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
                <td className={BORDER_CELL} />
              </tr>
            ))}

            {/* Bottom TOTAL Row (left 3 cells borderless matching exact sample) */}
            <tr className="h-[34px]">
              <td className="border-0" />
              <td className="border-0" />
              <td className="border-0 pr-[0.55em] text-right font-bold uppercase align-middle text-[1.05em] whitespace-nowrap">
                TOTAL
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.total} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.cash} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.savings} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.tithes} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell
                  currency={currency}
                  amount={totals.missionsOffering}
                  showZeroDash
                  bold
                />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.youth} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.women} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.children} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.evangelism} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell currency={currency} amount={totals.pemem} showZeroDash bold />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell
                  currency={currency}
                  amount={totals.freewillOffering}
                  showZeroDash
                  bold
                />
              </td>
              <td className={`${BORDER_CELL} px-[0.42em] py-[0.55em] align-middle whitespace-nowrap`}>
                <AccountingCell
                  currency={currency}
                  amount={totals.localOffering}
                  showZeroDash
                  bold
                />
              </td>
            </tr>
          </tbody>
        </table>

        {/* Signatories & Page Footer Matching Exact Sample */}
        <div className="mt-10 pt-2 grid grid-cols-12 text-[9.5px] leading-[1.65] text-black">
          <div className="col-span-3" />
          <div className="col-span-4 space-y-1">
            <div className="font-medium">Financial Secretary</div>
            <div className="flex items-baseline gap-3">
              <span>Name</span>
              {financialSecretaryName && (
                <span className="font-semibold">{financialSecretaryName}</span>
              )}
            </div>
            <div>Sign</div>
          </div>
          <div className="col-span-4 space-y-1">
            <div className="font-medium">Presiding Elder</div>
            <div className="flex items-baseline gap-3">
              <span>Name</span>
              {presidingElderName && <span className="font-semibold">{presidingElderName}</span>}
            </div>
            <div>Sign</div>
          </div>
          <div className="col-span-1 text-right self-start">Page 1</div>
        </div>
      </div>
    </div>
  );
}

/*
 * Draws the two photos of the demo and of the browser tests, into `scripts/demo/photos`:
 * a supplier's bill and a prescription. Everybody and everything on them is made up. They
 * have no date, because the seeds keep them with a new one each time.
 *
 *   npx tsx scripts/demo/make-photos.ts
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { shrinkPhoto } from '@/domain/photo-image';

const FOLDER = 'scripts/demo/photos';
const FONT =
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2';

/** Whoever unpacked the boxes ticked off each line. */
const TICK = '<svg class="tick" viewBox="0 0 30 30"><path d="M3 17l8 9L28 3"/></svg>';
const SIGNATURE = `<svg class="signature" viewBox="0 0 240 90"><path d="M8 62C30 8 54 4 46
  38S20 88 34 70 74 30 78 44s-14 28 0 20 18-26 26-18-8 24 6 16 22-34 28-20-10 28 6 18 26-22
  40-16 20 6 48-10M20 80c60-12 130-14 196-6"/></svg>`;

/** `PHOTOGRAPHED_DELIVERY` in `catalog.ts` enters these lines. The rates are before GST. */
const BILL = `
  <header>
    <div>
      <h1>Example Distributors</h1>
      <p>Wholesale medicines<br>12 Sample Market, Example Nagar</p>
    </div>
    <div class="right">
      <h2>Tax invoice</h2>
      <p>No. <b>ED/0412</b></p>
    </div>
  </header>
  <section class="to">
    <p>Sold to</p>
    <p><b>Example Pharmacy</b><br>Example Clinic, 4 Sample Road</p>
  </section>
  <table>
    <thead>
      <tr>
        <th>Medicine</th><th>Batch</th><th>Expiry</th><th>Pack of</th>
        <th>Packs</th><th>MRP</th><th>Rate</th><th>Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Ibuprofen 400</td><td>IBX2607</td><td>06/2030</td><td>15</td>
        <td>30${TICK}</td><td>28.00</td><td>20.00</td><td>600.00</td>
      </tr>
      <tr>
        <td>Cetirizine 10</td><td>CTZ1184</td><td>09/2030</td><td>10</td>
        <td>40${TICK}</td><td>18.00</td><td>12.50</td><td>500.00</td>
      </tr>
      <tr>
        <td>Pantoprazole 40</td><td>PNT0935</td><td>12/2030</td><td>15</td>
        <td>40${TICK}</td><td>140.00</td><td>96.00</td><td>3,840.00</td>
      </tr>
    </tbody>
  </table>
  <dl>
    <dt>Goods</dt><dd>4,940.00</dd>
    <dt>CGST 2.5%</dt><dd>123.50</dd>
    <dt>SGST 2.5%</dt><dd>123.50</dd>
    <dt class="total">Total, Rs</dt><dd class="total">5,187.00</dd>
  </dl>
  <p class="words">Rupees five thousand one hundred and eighty-seven only</p>
  <footer>
    <p>Pay within 30 days.<br>MRP is for one pack and includes GST.</p>
    <div class="right">${SIGNATURE}<p>For Example Distributors</p></div>
  </footer>`;

const PRESCRIPTION = `
  <header>
    <div>
      <h1>Dr Demo One</h1>
      <p>MBBS, MD (Medicine)<br>General Medicine</p>
    </div>
    <div class="right">
      <h2>Example Clinic</h2>
      <p>4 Sample Road, Example Nagar<br>Monday to Saturday, 10 am to 1 pm</p>
    </div>
  </header>
  <section class="patient">
    <p>Patient<br><b>Asha Example</b></p>
    <p>Age and sex<br><b>34 y, Female</b></p>
    <p>Weight<br><b>58 kg</b></p>
  </section>
  <p class="finding"><b>Complaint:</b> fever and sore throat for 2 days</p>
  <p class="finding"><b>Found:</b> temperature 100.4 °F, throat red, chest clear</p>
  <p class="rx">Rx</p>
  <ol>
    <li><b>Paracetamol 650</b><span>1 tablet, 3 times a day after food, for 3 days</span></li>
    <li><b>Cetirizine 10</b><span>1 tablet at night, for 5 days</span></li>
    <li><b>Pantoprazole 40</b><span>1 tablet before breakfast, for 5 days</span></li>
  </ol>
  <p class="finding"><b>Advice:</b> rest, warm fluids, salt water gargle</p>
  <footer>
    <p>Come again after 3 days<br>if the fever has not gone.</p>
    <div class="right">${SIGNATURE}<p>Dr Demo One</p></div>
  </footer>`;

const page = (paper: string, font: Buffer) => `<!doctype html>
  <style>
    @font-face {
      font-family: Inter;
      font-weight: 100 900;
      src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');
    }
    * { box-sizing: border-box; margin: 0; }
    /* The desk it was photographed on. */
    body {
      width: 1200px;
      height: 1600px;
      overflow: hidden;
      background: linear-gradient(160deg, #8b8178, #6d645d);
      color: #22262e;
      font: 450 27px/40px Inter;
      font-variant-numeric: tabular-nums;
    }
    main {
      position: absolute;
      inset: 44px 40px;
      display: flex;
      flex-direction: column;
      padding: 40px 48px 52px;
      background: linear-gradient(155deg, #fefdfa 40%, #ece9e2);
      box-shadow: 0 3px 6px rgb(0 0 0 / 35%), 0 18px 44px rgb(0 0 0 / 35%);
      rotate: -0.6deg;
    }
    b { font-weight: 640; }
    .example {
      margin-bottom: 36px;
      color: #6b6f78;
      font-size: 24px;
      text-align: center;
    }
    header, footer { display: flex; justify-content: space-between; gap: 40px; }
    header { padding-bottom: 32px; border-bottom: 4px solid #1f4d63; }
    h1 { color: #1f4d63; font-size: 50px; line-height: 60px; letter-spacing: -0.02em; }
    h2 { font-size: 34px; line-height: 60px; }
    .right { text-align: right; }
    footer { align-items: end; margin-top: auto; }
    footer .right { text-align: center; }
    svg { fill: none; stroke: #23409a; stroke-linecap: round; stroke-linejoin: round; }
    .signature { width: 260px; stroke-width: 3.5; }

    .to { display: flex; gap: 32px; padding: 32px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 24px; }
    th { padding: 14px 0; border-block: 2px solid #22262e; font-size: 22px; }
    td { height: 92px; border-bottom: 1px solid #aeb0b4; white-space: nowrap; }
    td:first-child { font-weight: 640; }
    th, td { text-align: left; }
    :is(th, td):nth-child(n + 4) { text-align: right; }
    :is(th, td):nth-child(5) { padding-right: 40px; }
    .tick { position: absolute; width: 32px; margin: 2px 0 0 4px; stroke-width: 4; }
    dl {
      display: grid;
      grid-template-columns: auto 190px;
      gap: 12px 40px;
      align-self: end;
      margin: 32px 0 40px;
      text-align: right;
    }
    dd { margin: 0; }
    .total { padding-top: 14px; font-size: 36px; font-weight: 680; }
    .words { padding: 20px 0; border-block: 1px solid #aeb0b4; }

    .patient {
      display: flex;
      justify-content: space-between;
      margin-bottom: 40px;
      padding: 24px 0;
      border-bottom: 1px solid #aeb0b4;
    }
    .patient b { font-size: 32px; }
    .finding { margin-bottom: 12px; font-size: 30px; }
    .rx { margin: 40px 0 24px; color: #1f4d63; font-size: 60px; font-weight: 680; }
    ol { padding-left: 48px; font-size: 32px; }
    li { margin-bottom: 36px; padding-left: 12px; line-height: 46px; }
    li b { display: block; font-size: 38px; }
  </style>
  <main><p class="example">Made-up example</p>${paper}</main>`;

const font = await readFile(FONT);
const browser = await chromium.launch();
try {
  await mkdir(FOLDER, { recursive: true });
  const tab = await browser.newPage({ viewport: { width: 1200, height: 1600 } });
  for (const [name, paper] of [
    ['supplier-bill', BILL],
    ['prescription', PRESCRIPTION],
  ] as const) {
    await tab.setContent(page(paper, font));
    await tab.evaluate(() => document.fonts.ready);
    const { content } = await shrinkPhoto(await tab.screenshot());
    const file = `${FOLDER}/${name}.webp`;
    await writeFile(file, content);
    console.log(`${file}: ${Math.round(content.length / 1024)} KB`);
  }
} finally {
  await browser.close();
}

# Indian rules behind the bills

Read in December 2026. Build OPD, IPD and lab bills as GST-exempt by default, and tax pharmacy sales per item. Keep a room-rent exception and a separate pharmacy cash memo. "Unverified" marks anything I could not confirm. This is not tax or legal advice, and the clinic's state, turnover and GST registration status are still unknown.

## 1. GST on healthcare
- Health care services by a clinical establishment (diagnosis or treatment, so OPD, IPD and lab) are Nil-rated under entry 74 of [Notification 12/2017-CT(Rate)](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification12-CGST.pdf). Cosmetic surgery and hair transplant are excluded unless reconstructive. Consultants' fees billed through the hospital are also exempt ([Circular 32/2018](https://cbic-gst.gov.in/pdf/circularno-32-cgst.pdf)).
- A non-ICU/CCU/ICCU/NICU room **above ₹5,000 per day** is taxed at 5% without input credit ([Notification 03/2022](https://gstcouncil.gov.in/sites/default/files/2024-05/03_2022-ctr-eng_1.pdf)). A [recent secondary guide](https://www.dhrunex.com/resources/gst-on-hospital-bills) says it still applies; I found no official repeal, but did not check every later amendment.
- Registration is generally needed above ₹20 lakh for services or mixed supplies (lower in some states) ([s.22](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter6/section22_v1.00.html), [summary](https://www.taxmann.com/post/blog/gst-registration-limit)). Turnover includes exempt receipts. A supplier of **only** exempt services need not register ([s.23](https://www.indiacode.nic.in/show-data?actid=AC_CEN_2_2_00042_201712_1517807328102&orderno=24)).
- An unregistered clinic must not collect GST ([s.32](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter7/section32_v1.00.html)).

## 2. GST on medicines

| Supply | Rate from 22 Sep 2025 | Source |
|---|---|---|
| Notified drugs | Nil | [Notification 10/2025](https://taxinformation.cbic.gov.in/view-pdf/1010437/ENG/Notifications) |
| Other medicines | 5% (the former 12% moved to 5% or Nil) | [Notification 9/2025](https://taxinformation.cbic.gov.in/view-pdf/1010436/ENG/Notifications), [PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2163785) |
| Bandages, gauze, diagnostic kits, gloves etc. | 5% | same PIB release |
| Cosmetics (HSN 3304) and similar non-medicines | 18% possible; check per item | [secondary](https://www.bookson.co.in/hsn-code-for-cosmetics) |

- Medicines and consumables used on **in-patients** form part of exempt healthcare ([TN advance ruling](https://gstcouncil.gov.in/sites/default/files/AAR/tn-22-aar-2022-be_well_hospitals_pvt_ltd.pdf)). **OPD and walk-in pharmacy sales are taxable** ([Kerala advance ruling](https://gstcouncil.gov.in/sites/default/files/AAR/ker_aar_118_2021_30.05.2021_moscmmh.pdf)). Advance rulings formally bind only the applicant.
- HSN: up to ₹5 crore turnover needs 4 digits, and may omit them on sales to unregistered buyers. Above ₹5 crore needs 6 ([Notification 78/2020](https://gstcouncil.gov.in/sites/default/files/2024-05/notfctn-78-central-tax-english-2020.pdf)). Store HSN on every item anyway.

## 3. Pharmacy cash memo (Drugs Rules, [Rule 65](https://indiankanoon.org/doc/147665881))
- **Every retail memo:** dealer name, address and sale licence number; memo serial number; drug name and quantity. Keep a copy.
- **Prescription supplies:** record entry serial, date, prescriber name and address, patient name and address, drug and quantity, and pharmacist signature. For Schedule C, H and H1 also record manufacturer, batch and expiry. A serially numbered cash memo book can serve for original-pack supplies.
- **Schedule H1:** a separate register (prescriber, patient, drug, quantity), kept **3 years**.
- **Other registers and records:** at least **2 years** from the last entry.
- A registered pharmacist must supervise prescription supplies. Expired stock must not be sold, so block it in software.

## 4. GST documents and numbering

| Document | When | Must contain |
|---|---|---|
| Tax invoice ([Rule 46](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html)) | Taxable supply | Supplier name, address, GSTIN; serial; date; recipient; HSN/SAC; description; quantity and unit; total and taxable value after discount; CGST/SGST rate and amount; reverse-charge flag; signature. Address and state for unregistered buyers at ₹50,000+ |
| Bill of supply ([Rule 49](https://cbic-gst.gov.in/gst-invoice-rules.html)) | Exempt supply | Supplier details, serial, date, recipient, HSN/SAC, description, value after discount, signature |
| Invoice-cum-bill of supply ([Rule 46A](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/documents/Central_Goods_and_Services_Tax_Rules__2017_26-December-2022.html)) | Mixed, unregistered buyer | Particulars of both |

- Serial numbers: consecutive, **at most 16 characters**, letters, digits, `-` and `/`, unique per April–March year. Several series are allowed, e.g. `OPD/26-27/000123`.
- Advances need a receipt voucher ([s.31(3)(d)](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter7/section31_v1.00.html)).
- GST records: 72 months from the annual-return due date ([s.36](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html)).

## 5. Patient data
- **DPDP:** the main duties start **13 May 2027** ([rule summary](https://imraan.in/compliance/dpdp/dpdp-rules-2025/), [official rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)); the government has [ruled out an extension](https://www.hindustantimes.com/india-news/no-extension-beyond-may-2027-for-dpdp-compliance-says-it-secretary-101797561164147.html).
- **Build for:** notice, encryption or masking, access control, access logs, backups, breach notice (Board report within 72 hours), and at least 1 year of logs ([same summary](https://imraan.in/compliance/dpdp/dpdp-rules-2025/)). Clinical establishments get a limited exemption from the child parental-consent rules.
- **Medical records:** keep in-patient records **3 years** from the start of treatment ([2002 Regulations 1.3.1](https://oldnmc.nmc.org.in/rules-regulations/code-of-medical-ethics-regulations-2002)), and supply copies within 72 hours of a request (1.3.2). The 2023 replacement is [held in abeyance](https://nmc.org.in/rules-regulation-nmc/43/file).
- State nursing-home rules may require more (**unverified** for this clinic). The [2016 EHR standards](https://esanjeevani.mohfw.gov.in/assets/guidelines/ehr_guidlines.pdf) say lifetime preservation; treat that as a standard, not a confirmed legal duty.
- **Hosting abroad:** DPDP permits it unless a country is restricted, and [no restriction was found](https://dpdpr.in/guides/cross-border-transfers/). Stricter sector laws still apply. An India region is my recommendation, not a requirement I found.

## 6. ABDM / ABHA
Adoption is **voluntary** ([Lok Sabha answer, 12 Dec 2025](https://sansad.in/getFile/loksabhaquestions/annex/186/AU2205_wgNeNZ.pdf?source=pqals)). Do not require ABHA; offer an optional field. Whether an insurer or scheme empanelment would require it is **unverified**.

## 7. Cash and PAN
The Income-tax Act 2025 and Rules 2026 have applied since 1 April 2026.
- **[Section 186](https://www.incometaxindia.gov.in/w/section-186-41)** (formerly 269ST): no receipt of **₹2,00,000 or more** other than by account-payee cheque or draft, or bank electronic modes. It applies per person per day, per transaction, or per event. So sum all instalments for one admission. The penalty equals the amount received ([summary](https://veritect.ai/legal-news/income-tax-cash-rules-changed-april-2026-no-january-2027-rule)).
- **PAN ([rule 159](https://www.incometaxindia.gov.in/documents/d/guest/en-notified-it-rules-2026-20-03-2026-pdf)):** I saw no hospital-specific entry in the table. The catch-all (item 16) requires PAN for goods or services **above ₹2,00,000 per transaction**, in any payment mode. Without PAN, take Form 97 and keep it 6 years.

## What the software should default to
1. OPD, IPD and lab lines: exempt, on a bill of supply (a plain receipt with no GSTIN or tax if unregistered).
2. Non-critical-care room above ₹5,000/day: 5% if registered; if unregistered, warn the owner to check registration.
3. OPD/walk-in pharmacy lines: per-item rate (Nil/5%/18%) and HSN; IPD medicines: exempt, on the admission bill.
4. Mixed taxable and exempt: invoice-cum-bill of supply.
5. Separate gapless series per bill type, reset each 1 April, 16 characters maximum; cancel, never delete.
6. Print clinic name, address, GSTIN and drug licence, number, date, patient and UHID, lines, discount, tax split, paid, mode, balance, signature.
7. Pharmacy lines print batch, expiry and manufacturer; capture prescriber and patient address; block expired stock; keep an H1 register.
8. Retain bills for 8 years (my conservative default covering 72 months), with longer holds for disputes; never auto-purge medical records.
9. Warn and block cash that would reach ₹2 lakh per person/day/admission; ask for PAN or Form 97 above ₹2 lakh.
10. Role-based logins, audit logs, encryption, backups; ABHA optional.

**Confirm with the clinic's CA:** GST registration status, state, turnover, who holds the pharmacy licence, and room tariffs.

**Method limits:** some official PDFs (the DPDP gazette and Notification 266210) failed to load, and the India Code copy of the 2002 Regulations timed out. Those points rest on the linked alternatives or search extracts.

### Critical Files for Implementation
The project holds no application code yet; a file listing showed only these, and I did not open either:
- `AGENTS.md`: project instructions to check before planning.
- `.omp/`: agent configuration directory.
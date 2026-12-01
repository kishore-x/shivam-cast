// Demo configuration + sample inbox. Everything here is editable from the UI –
// salespeople, industries, routing rules and templates are placeholders, not hardcoded logic.
import * as XLSX from 'xlsx';
import { hashPassword, uid, now } from './store.js';

const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

export function seedDb() {
  const ind = (name, description, keywords) => ({ id: uid('ind_'), name, description, keywords, active: true });
  const industries = [
    // Shivam Cast's seven industry verticals (from the company's product positioning)
    ind('Power & Energy', 'Expansion joints for steam lines, boilers, turbines and heat recovery systems in power generation plants.', ['power plant', 'power station', 'power generation', 'thermal', 'boiler', 'turbine', 'steam line', 'flue gas', 'HRSG', 'heat recovery', 'MW', 'captive power', 'TPS']),
    ind('Oil & Gas', 'Metallic and rubber joints for refineries, petrochemical pipelines and offshore applications.', ['refinery', 'oil & gas', 'oil and gas', 'crude', 'FCC', 'LNG', 'offshore platform', 'hydrocarbon', 'petroleum', 'upstream', 'terminal']),
    ind('Steel & Cement', 'High-temperature joints for exhaust ducts, kilns and heavy-duty piping in cement and steel plants.', ['steel plant', 'blast furnace', 'kiln', 'cement', 'hot blast', 'sinter', 'DRI', 'rolling mill', 'coke oven', 'preheater', 'clinker']),
    ind('Chemical & Process', 'Corrosion-resistant joints for chemical transfer, process pipelines and acid handling.', ['chemical', 'acid', 'reactor', 'process pipeline', 'process plant', 'caustic', 'fertiliser', 'fertilizer', 'ammonia', 'corrosive', 'pharma']),
    ind('HVAC & Building Services', 'Flexible rubber and fabric joints for chilled water lines, air ducts and HVAC systems in commercial buildings.', ['HVAC', 'chiller', 'chilled water', 'cooling tower', 'AHU', 'air duct', 'district cooling', 'MEP', 'mall', 'commercial building', 'building services']),
    ind('Marine & Shipbuilding', 'Expansion joints for ship engine exhausts, sea-water cooling lines and onboard piping in shipbuilding and ship repair.', ['marine', 'ship', 'shipyard', 'shipbuilding', 'vessel', 'naval', 'sea water', 'seawater', 'engine room', 'dry dock', 'hull']),
    ind('Water & Wastewater', 'Slip-type and rubber joints for pump stations, treatment plants and utility pipelines.', ['wastewater', 'waste water', 'sewage', 'STP', 'WTP', 'water treatment', 'pump station', 'pumping station', 'municipal', 'water supply', 'slip type', 'desalination', 'jal']),
    ind('Unknown', 'Industry could not be determined – always routed to manual review.', []),
  ];
  const sp = (name, email, phone, designation, isFallback = false) => ({ id: uid('sp_'), name, email, phone, designation, active: true, isFallback, zohoUserId: '' });
  // One salesperson per vertical. Placeholders – rename / re-map from Salespersons and Industry Routing Rules.
  const salespersons = [
    sp('Arjun Rao', 'arjun.rao@shivamcast.demo', '+91 98250 11001', 'Vertical Sales – Power & Energy'),
    sp('Vikram Desai', 'vikram.desai@shivamcast.demo', '+91 98250 11002', 'Vertical Sales – Oil & Gas'),
    sp('Rakesh Menon', 'rakesh.menon@shivamcast.demo', '+91 98250 11003', 'Vertical Sales – Steel & Cement'),
    sp('Priya Iyer', 'priya.iyer@shivamcast.demo', '+91 98250 11004', 'Vertical Sales – Chemical & Process'),
    sp('Neha Shah', 'neha.shah@shivamcast.demo', '+91 98250 11005', 'Vertical Sales – HVAC & Building Services'),
    sp('Imran Shaikh', 'imran.shaikh@shivamcast.demo', '+91 98250 11006', 'Vertical Sales – Marine & Shipbuilding'),
    sp('Kavya Reddy', 'kavya.reddy@shivamcast.demo', '+91 98250 11007', 'Vertical Sales – Water & Wastewater'),
  ];
  const byName = (n) => industries.find((i) => i.name === n).id;
  const rule = (industry, spIdx, priority = 1) => ({ id: uid('rr_'), industryId: byName(industry), salespersonId: salespersons[spIdx].id, priority, active: true });
  // Vertical N → Salesperson N. "Unknown" has no rule and no fallback, so it always lands in the manual review queue.
  const routingRules = industries.filter((i) => i.name !== 'Unknown').map((i, n) => rule(i.name, n));

  const users = [
    { id: uid('usr_'), name: 'Admin – Sales Manager', email: 'admin@shivamcast.demo', role: 'admin', salespersonId: null, password: hashPassword('shivam123') },
    ...salespersons.map((s) => ({ id: uid('usr_'), name: s.name, email: s.email, role: 'salesperson', salespersonId: s.id, password: hashPassword('shivam123') })),
  ];

  const templates = [
    {
      id: uid('tpl_'),
      type: 'acknowledgement',
      name: 'Enquiry Acknowledgement',
      active: true,
      subject: '{{original_subject}} – Acknowledgement ({{enquiry_id}})',
      body: `Dear {{customer_name}},

Thank you for contacting {{company}}.

We have received your enquiry regarding {{product}} (our reference: {{enquiry_id}}).

Our sales and technical team will review the details and get back to you shortly.
If any additional technical information is required, our team will contact you.

Thank you for considering {{company}}.

Best regards,
{{salesperson_name}}
{{salesperson_designation}}
Sales Team, {{company}}
{{salesperson_phone}}`,
    },
    {
      id: uid('tpl_'),
      type: 'clarification',
      name: 'Technical Clarification Request',
      active: true,
      subject: 'Technical Details Required – {{original_subject}} ({{enquiry_id}})',
      body: `Dear {{customer_name}},

Thank you for your enquiry.

To help our engineering team review your requirement and prepare an appropriate proposal, could you please share the following details?

{{missing_list}}
{{verify_list}}
If a general arrangement drawing or datasheet is available, please attach it to your reply.

Best regards,
{{salesperson_name}}
{{salesperson_designation}}
Sales Team, {{company}}
{{salesperson_phone}}`,
    },
  ];

  const requiredFields = [
    ['quantity', true], ['nominal_diameter', true], ['overall_length', true], ['pressure_rating', true], ['temperature', true],
    ['material_grade', true], ['movement_requirements', true], ['end_connection', true],
    ['joint_type', false], ['bellows_material', false], ['number_of_plies', false], ['operating_conditions', false], ['applicable_standards', false], ['drawing_availability', false],
  ].map(([key, required]) => ({ key, required }));

  return {
    version: 1,
    counters: {},
    settings: {
      companyName: 'Shivam Cast',
      companyDomain: 'shivamcast.demo',
      salesInbox: 'sales@shivamcast.demo',
      monitoringStartDate: ago(24 * 7),
      historicalImport: false,
      historicalImportFrom: ago(24 * 90),
      syncIntervalMin: 5,
      thresholds: { classification: 0.7, industry: 0.6 },
      crmCreateOn: 'auto',
      zohoDedupe: true,
      demoMode: true,
      gmail: { pushToken: uid('push_') },
    },
    industries,
    salespersons,
    routingRules,
    users,
    templates,
    requiredFields,
    emails: [],
    enquiries: [],
    drafts: [],
    crm: { leads: [], accounts: [], contacts: [], activities: [] },
    logs: [],
    notifications: [],
    demoInbox: demoEmails(),
  };
}

// Production first start: the real configuration (industry verticals, email templates, required fields)
// without any demo record – no placeholder salespeople, routing rules, demo users or sample inbox.
// The only account is the administrator from the environment, who must change the password at first sign-in.
export function seedProductionDb({ adminEmail, adminPassword, adminName, companyName, companyDomain, salesInbox }) {
  const base = seedDb();
  return {
    ...base,
    settings: { ...base.settings, demoMode: false, companyName: companyName || 'Shivam Cast', companyDomain: companyDomain || '', salesInbox: salesInbox || '', monitoringStartDate: now() },
    salespersons: [],
    routingRules: [],
    users: [{ id: uid('usr_'), name: adminName || 'Administrator', email: String(adminEmail).trim().toLowerCase(), role: 'admin', salespersonId: null, password: hashPassword(adminPassword), mustChangePassword: true, createdAt: now() }],
    demoInbox: [],
    securityLog: [],
  };
}

// ---------- sample attachments ----------
function makePdf(lines) {
  const esc = (s) => s.replace(/([()\\])/g, '\\$1');
  const content = `BT /F1 11 Tf 50 790 Td 14 TL\n${lines.map((l) => `(${esc(l)}) Tj T*`).join('\n')}\nET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

function makeXlsx(rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Datasheet');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

const att = (filename, mimeType, buffer) => ({ filename, mimeType, buffer: buffer.toString('base64') });

function demoEmails() {
  return [
    {
      hoursAgo: 30,
      from: { name: 'Rajesh Kulkarni', email: 'rajesh.kulkarni@vindhyathermal.example' },
      subject: 'RFQ – Metallic Expansion Joints for Unit-2 Flue Gas Duct',
      body: `Dear Sir,

We are inviting your quotation for metallic expansion bellows for our 2 x 250 MW thermal power plant, Unit-2 flue gas duct and boiler feed lines.

Project: Vindhya TPS Unit-2 R&M
Quantity: 6 Nos
Type: Single bellows expansion joint with tie rods
Size: DN 800
Overall length: 650 mm
Design pressure: 3.5 bar(g)
Design temperature: 400 °C
Bellows material: SS 321
Flange material: ASTM A105, flanged ends
Plies: 2 ply
Design code: EJMA 10th edition
Movement: axial compression 40 mm, lateral 10 mm
Delivery location: Site stores, Singrauli, MP
Required delivery: within 10 weeks from PO

Please find the GA drawing attached. Kindly quote at the earliest.

Regards,
Rajesh Kulkarni
Manager – Mechanical Maintenance
Vindhya Thermal Power Ltd
Singrauli, Madhya Pradesh, India
+91 98765 43210
www.vindhyathermal.example`,
      attachments: [att('GA_Drawing_DN800_EJ.pdf', 'application/pdf', makePdf(['GA DRAWING - SINGLE BELLOWS EXPANSION JOINT DN 800', 'Tag: EJ-2-FG-01 to 06', 'OAL: 650 mm   Design Pressure: 3.5 bar(g)   Design Temp: 400 C', 'Bellows: SS 321, 2 ply   Flanges: ASTM A105 PN10', 'Axial compression 40 mm, Lateral 10 mm', 'Code: EJMA 10th edition', 'Drawing No. VTPL-MECH-2214 Rev 0']))],
    },
    {
      hoursAgo: 5,
      from: { name: 'S. Menon', email: 'procurement@keralapowergen.example' },
      subject: 'Expansion joint enquiry',
      body: `Hello,

We require an expansion joint for our power plant. Please share your quotation for 10 units.

Thanks & regards,
S. Menon
Purchase Department
Kerala PowerGen Pvt Ltd
Kochi, India
+91 94470 22110`,
      attachments: [],
    },
    {
      hoursAgo: 12,
      from: { name: 'Ayesha Khan', email: 'ayesha@bluefrost-hvac.example' },
      subject: 'Enquiry: Bellows for chiller plant pump connections – Mall project',
      body: `Hi Team,

We are the MEP contractor for a commercial mall project in Dubai and need metallic bellows to absorb pump vibration on the chilled water lines of the chiller plant.

Project Name: Marina Heights Mall – Central Chiller Plant
Quantity: 24 Nos
Size: DN 150
Pressure: PN 16
End connection: flanged, rotating flange
Medium: chilled water, operating temperature 6 °C

Complete datasheet attached in Excel. Please send your best offer with lead time.

Best regards,
Ayesha Khan
Procurement Engineer
BlueFrost HVAC Projects LLC
Dubai, UAE
+971 50 123 4567`,
      attachments: [att('Bellows_Datasheet_ChillerPlant.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', makeXlsx([
        ['Item', 'Tag', 'Size', 'Qty', 'Pressure', 'Temperature', 'Material', 'Overall length', 'Movement'],
        [1, 'CHW-P1..P12 suction', 'DN 150', 12, 'PN 16', '6 °C', 'Bellows SS 304, flanges CS', '300 mm', 'Axial ±10 mm, lateral 5 mm'],
        [2, 'CHW-P1..P12 discharge', 'DN 150', 12, 'PN 16', '6 °C', 'Bellows SS 304, flanges CS', '300 mm', 'Axial ±10 mm, lateral 5 mm'],
      ]))],
    },
    {
      hoursAgo: 20,
      from: { name: 'Mahesh Patel', email: 'mahesh.patel@kutchrefinery.example' },
      subject: 'Request for quotation – Universal expansion joints, FCC unit revamp',
      body: `Dear Shivam Cast team,

For our refinery FCC unit revamp at Jamnagar we need universal expansion joints for the hot gas line.

Quantity: 3 sets
Nominal size: 18 inch NB
Pressure: class 300
Design temperature: 350 °C
Service: hydrocarbon vapour
End connection: weld end
Applicable code: ASME B31.3 and EJMA

The CAD drawing is attached (DWG). Please review and quote. Delivery to Jamnagar refinery site.

Regards,
Mahesh Patel
Lead Piping Engineer
Kutch Refinery Projects Pvt Ltd
Jamnagar, Gujarat
+91 99099 88776`,
      attachments: [att('FCC_HotGas_UEJ_layout.dwg', 'application/acad', Buffer.from('AC1032' + '\0'.repeat(64) + 'binary-cad-placeholder', 'latin1'))],
    },
    {
      hoursAgo: 9,
      from: { name: 'Dr. Kavita Joshi', email: 'kavita.joshi@saurashtrachem.example' },
      subject: 'Requirement of PTFE lined / SS316L bellows for acid service',
      body: `Dear Sir/Madam,

Our chemical plant in Vadodara requires expansion bellows for a sulphuric acid transfer line from the reactor.

Quantity: 4 Nos
Size: DN 100
Material: SS 316L
Operating temperature: 90 °C
Medium: 98% sulphuric acid

Kindly advise suitable construction and send quotation.

Regards,
Dr. Kavita Joshi
Head – Projects
Saurashtra Specialty Chemicals Ltd
Vadodara, Gujarat, India
+91 98980 12345`,
      attachments: [],
    },
    {
      hoursAgo: 11,
      from: { name: 'Capt. Sanjay Pillai', email: 'sanjay.pillai@konkanshipyard.example' },
      subject: 'RFQ – Exhaust bellows for main engine, new-build tug series',
      body: `Dear Sir,

Our shipyard is building a series of 4 harbour tugs and we need expansion bellows for the main engine exhaust and the sea water cooling lines in the engine room.

Quantity: 8 Nos (2 per vessel)
Size: DN 350 for exhaust
Design temperature: 480 °C
End connection: flanged
Bellows material: SS 321

Please quote with class approval details if available.

Regards,
Capt. Sanjay Pillai
Technical Superintendent
Konkan Shipyard & Marine Engineers Pvt Ltd
Ratnagiri, India
+91 98220 33445`,
      attachments: [],
    },
    {
      hoursAgo: 4,
      from: { name: 'Er. Meena Kulkarni', email: 'ee.projects@nagarjalboard.example' },
      subject: 'Enquiry – Dismantling / slip type joints for raw water pumping station',
      body: `Sir,

For the augmentation of our raw water pumping station and the connected water treatment plant, we require slip type expansion joints for the pump discharge header.

Quantity: 12 Nos
Size: DN 600
Pressure: PN 10
Medium: raw water, ambient temperature

Kindly submit your budgetary offer.

Regards,
Er. Meena Kulkarni
Executive Engineer (Projects)
Nagar Jal Board – Municipal Water Supply Division
Nagpur, India
+91 71220 56789`,
      attachments: [],
    },
    {
      hoursAgo: 3,
      from: { name: 'Industrial Expo Weekly', email: 'newsletter@expoweekly.example' },
      subject: 'This week: 12 trends in industrial piping | Register for PipeTech 2027',
      body: `View in browser

Top stories this week: valves, pumps, expansion joints and more.
Register now for PipeTech 2027 webinar series.

You are receiving this newsletter because you subscribed. Unsubscribe here.`,
      attachments: [],
    },
    {
      hoursAgo: 7,
      from: { name: 'Sunil Agarwal', email: 'sales@steelstripsindia.example' },
      subject: 'Supplier introduction – SS 321 / SS 304 precision strips',
      body: `Dear Purchase Manager,

We are a leading supplier of stainless steel precision strips (SS 304, 316L, 321) used by bellows manufacturers. Please find our product catalog attached and let us introduce our company.

Regards,
Sunil Agarwal
Steel Strips India`,
      attachments: [],
    },
    {
      hoursAgo: 2,
      from: { name: 'Ravi', email: 'ravi.k.1988@gmail.com' },
      subject: 'Need help',
      body: `Hi, I got your number from a friend. We have a requirement, can someone call me back? Something about bellows for our line.

Ravi
9845012345`,
      attachments: [],
    },
    {
      hoursAgo: 15,
      from: { name: 'Anil Verma', email: 'anil.verma@chhattisgarhsteel.example' },
      subject: 'Enquiry for hot blast main expansion joints – Blast Furnace #2',
      body: `Dear Sir,

We require refractory lined expansion joints for the hot blast main of our blast furnace at our integrated steel plant in Raipur.

Quantity: 2 Nos
Size: 1600 mm ID
Design temperature: 1250 °C (gas), shell 150 °C
Design pressure: 4.5 bar(g)
End connection: weld end

Kindly send your offer along with past references.

Regards,
Anil Verma
DGM – Projects
Chhattisgarh Steel & Power Ltd
Raipur, India
+91 77100 45678`,
      attachments: [],
    },
  ].map((e) => ({ ...e, id: uid('demo_') }));
}

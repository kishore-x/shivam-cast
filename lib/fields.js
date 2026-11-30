// Canonical field definitions for enquiry extraction.
// Every extracted field carries { value, source, confidence, status }.

export const FIELD_GROUPS = [
  {
    key: 'customer',
    label: 'Customer Information',
    fields: [
      ['customer_name', 'Customer Name'],
      ['company_name', 'Company Name'],
      ['email', 'Email Address'],
      ['phone', 'Phone Number'],
      ['country', 'Country'],
      ['city', 'City'],
      ['website', 'Website'],
    ],
  },
  {
    key: 'enquiry',
    label: 'Enquiry Information',
    fields: [
      ['enquiry_subject', 'Enquiry Subject'],
      ['product_category', 'Product Category'],
      ['product_name', 'Product Name'],
      ['quantity', 'Quantity'],
      ['application', 'Application'],
      ['project_name', 'Project Name'],
      ['delivery_location', 'Delivery Location'],
      ['required_delivery_date', 'Required Delivery Date'],
    ],
  },
  {
    key: 'specs',
    label: 'Technical Specifications',
    fields: [
      ['joint_type', 'Expansion Joint Type'],
      ['nominal_diameter', 'Nominal Diameter'],
      ['overall_length', 'Overall Length'],
      ['pressure_rating', 'Pressure Rating'],
      ['temperature', 'Temperature'],
      ['material_grade', 'Material Grade'],
      ['bellows_material', 'Bellows Material'],
      ['number_of_plies', 'Number of Plies'],
      ['movement_requirements', 'Movement Requirements'],
      ['end_connection', 'End Connection'],
      ['operating_conditions', 'Operating Conditions'],
      ['applicable_standards', 'Applicable Standards'],
      ['drawing_availability', 'Drawing Availability'],
      ['other_requirements', 'Other Technical Requirements'],
    ],
  },
];

export const ALL_FIELDS = FIELD_GROUPS.flatMap((g) => g.fields.map(([key, label]) => ({ key, label, group: g.key })));
export const FIELD_LABEL = Object.fromEntries(ALL_FIELDS.map((f) => [f.key, f.label]));

export const EMAIL_CATEGORIES = [
  'New Customer Enquiry',
  'Existing Customer Follow-up',
  'Quotation Request',
  'Technical Clarification',
  'Order-related Communication',
  'Vendor / Supplier Email',
  'Spam / Irrelevant',
  'Other',
];

// Categories that should create an enquiry when classified confidently.
export const LEAD_CATEGORIES = ['New Customer Enquiry', 'Quotation Request'];

export const EXTRACTION_STATUS = ['Available', 'Missing', 'Needs Verification'];
export const SOURCES = ['email_body', 'email_signature', 'attachment', 'not_found'];

export const ENQUIRY_STATUSES = [
  'Manual Review',
  'Assigned',
  'Approved',
  'Acknowledged',
  'Awaiting Customer',
  'Irrelevant',
  'Duplicate',
];

export const missingField = () => ({ value: '', source: 'not_found', confidence: 0, status: 'Missing' });

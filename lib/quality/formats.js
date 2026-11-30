// Report format definitions. NOTE: the PMI / Dimension / Overlay layouts below follow sample reports that turned out to
// belong to another company – they are PLACEHOLDERS until Shivam Cast's own formats are received. In-Process and Final Testing were specified in the brief
// (no existing format) and are marked configurable.
// `auto` = filled from Sales / Design / Production records when a report is created; always editable before approval.

const kv = (key, label, auto) => ({ key, label, auto });

export const FORMATS = {
  dimensional: {
    type: 'dimensional', label: 'Dimensional Inspection Report', short: 'Dimension Report', prefix: 'DMI', source: 'Placeholder layout (sample from another company) – replace with Shivam Cast’s own Dimension Report format',
    sections: [
      { key: 'report', title: 'Report Details', layout: 'kv', half: true, fields: [
        kv('reportNumber', 'Report Number', 'number'), kv('inspectionDate', 'Inspection Date', 'today'), kv('vendor', 'Vendor', 'company'), kv('customer', 'Customer', 'customer'),
        kv('description', 'Description', 'description'), kv('drawingNumber', 'Drawing Number', 'drawingNo'), kv('drawingRev', 'Drawing Rev.', 'drawingRev'),
        kv('poNumber', 'PO Number', 'soNo'), kv('qapNumber', 'QAP No. with Revision', 'qapNo'), kv('materialCode', 'Material Code', 'material'), kv('heatNumber', 'Heat Number', 'heat') ] },
      { key: 'inspection', title: 'Inspection Details', layout: 'kv', half: true, fields: [
        kv('gauge', 'Gauge / Instrument'), kv('visualInspection', 'Visual Inspection'), kv('inspectorName', 'Inspector Name', 'user') ] },
      { key: 'machining', title: 'Machining Details', layout: 'kv', half: true, fields: [kv('machiningNotes', 'Notes')] },
    ],
    // measurement table – one per component, recorded per serial number
    measureColumns: ['#', 'Characteristic', 'Nominal Dimension', 'Tolerance', 'Actual Meas. 1', 'Actual Meas. 2', 'Actual Meas. 3', 'Pass/Fail Status', 'Inspection Remarks'],
  },
  pmi: {
    type: 'pmi', label: 'PMI Report', short: 'PMI Report', prefix: 'PMI', source: 'Placeholder layout (sample from another company) – replace with Shivam Cast’s own PMI Report format',
    sections: [
      { key: 'report', title: 'Report Details', layout: 'kv', fields: [
        kv('reportNo', 'Report No.', 'number'), kv('date', 'Date', 'today'), kv('customer', 'Customer', 'customer'), kv('itemNo', 'Item No.', 'soNo'), kv('quantity', 'Quantity', 'quantity'),
        kv('sizeClass', 'Valve Size & Class', 'size'), kv('typeComp', 'Valve Type / Comp.', 'component'), kv('baseMaterial', 'Base Material', 'material'), kv('overlayMaterial', 'Overlay Material'),
        kv('drawingNo', 'Drawing No.', 'drawingNo'), kv('heatNo', 'Heat No.', 'heat'), kv('inspectedBy', 'Inspected By', 'user') ] },
      { key: 'instrument', title: 'Instrument Details', layout: 'kv', fields: [kv('instrument', 'Instrument'), kv('instrumentSerial', 'Serial No.'), kv('calibrationDue', 'Calibration Due')] },
      { key: 'readings', title: 'PMI Readings', layout: 'table', columns: [
        { key: 'location', label: 'Location' }, { key: 'heat', label: 'Heat No.' }, { key: 'reading', label: 'Reading', num: true }, { key: 'ni', label: 'Ni %', num: true },
        { key: 'cr', label: 'Cr %', num: true }, { key: 'mo', label: 'Mo %', num: true }, { key: 'fe', label: 'Fe %', num: true }, { key: 'nb', label: 'Nb %', num: true }, { key: 'ti', label: 'Ti %', num: true } ],
        note: 'Element columns as on the supplied format. Limits / acceptance are not built in – take them from the approved specification.' },
      { key: 'drawing', title: 'Annotated Drawing', layout: 'file' },
    ],
  },
  overlay: {
    type: 'overlay', label: 'Overlay Report', short: 'Overlay Report', prefix: 'OVL', source: 'Placeholder layout (sample from another company) – replace with Shivam Cast’s own Overlay Report format',
    sections: [
      { key: 'report', title: 'Report Details', layout: 'kv', half: true, fields: [
        kv('reportNumber', 'Report Number', 'number'), kv('reportDate', 'Report Date', 'today'), kv('vendorName', 'Vendor Name', 'company'), kv('customer', 'Customer', 'customer'),
        kv('poNumber', 'PO Number', 'soNo'), kv('nbdnNumber', 'NBDN Number'), kv('materialCode', 'Material Code', 'material'), kv('drawingNo', 'Drawing No.', 'drawingNo'),
        kv('wpsNo', 'WPS No.'), kv('itemDesc', 'Item / Desc.', 'description'), kv('quantity', 'Quantity', 'quantity'), kv('baseMatGrade', 'Base Mat. Grade', 'material'), kv('heatNo', 'Heat No.', 'heat') ] },
      { key: 'welding', title: 'Welding Details', layout: 'kv', half: true, fields: [
        kv('jobCardNo', 'Job Card No.', 'jobId'), kv('jobCardDate', 'Job Card Date', 'jobDate'), kv('welderName', 'Welder Name', 'welder'), kv('dateOfWelding', 'Date of Welding', 'weldDate'),
        kv('process', 'Process'), kv('depositMaterial', 'Deposit Material'), kv('awsClass', 'AWS Class No.'), kv('consumableMake', 'Consumable Make'), kv('batchNo', 'Batch No.'),
        kv('hardRequired', 'Hard. Required'), kv('hardActual', 'Hard. Actual'), kv('depRequired', 'Dep. Required') ] },
      { key: 'lpt', title: 'LPT / NDE Details', layout: 'kv2', fields: [
        kv('procedureRef', 'Procedure Ref.'), kv('penetDwell', 'Penet. Dwell Time'), kv('penetrantType', 'Type of Penetrant'), kv('devApplication', 'Dev. Application'),
        kv('stageOfTest', 'Stage of Test'), kv('devDwell', 'Dev. Dwell Time'), kv('surfaceCondition', 'Surface Condition'), kv('postCleaning', 'Post Cleaning'),
        kv('penetApplication', 'Penet. Application'), kv('evaluation', 'Evaluation'), kv('penetRemoval', 'Penet. Removal') ] },
      { key: 'signoff', title: 'Sign-off', layout: 'kv', fields: [kv('remarks', 'Remarks'), kv('inspectedBy', 'Inspected By', 'user')] },
    ],
  },
  inprocess: {
    type: 'inprocess', label: 'In-Process Inspection Report', short: 'In-Process Inspection', prefix: 'IPI', source: 'New format (configurable) – no existing Shivam Cast format supplied',
    sections: [
      { key: 'job', title: 'Job Information', layout: 'kv', half: true, fields: [
        kv('reportNumber', 'Report Number', 'number'), kv('customer', 'Customer', 'customer'), kv('soNo', 'Sales Order Number', 'soNo'), kv('jobCardNo', 'Job Card Number', 'jobId'),
        kv('product', 'Product', 'description'), kv('component', 'Component', 'component'), kv('quantity', 'Quantity', 'quantity'), kv('serialNo', 'Serial Number', 'serials'),
        kv('drawingNo', 'Drawing Number', 'drawingNo'), kv('qapNo', 'QAP Number and Revision', 'qapNo') ] },
      { key: 'process', title: 'Process Information', layout: 'kv', half: true, fields: [
        kv('process', 'Manufacturing Process', 'step'), kv('stage', 'Inspection Stage', 'section'), kv('inspectionDate', 'Inspection Date', 'today'), kv('inspector', 'Inspector', 'user'), kv('operator', 'Operator', 'welder') ] },
      { key: 'checks', title: 'Inspection Details', layout: 'table', columns: [
        { key: 'parameter', label: 'Inspection Parameter' }, { key: 'reference', label: 'Reference Specification' }, { key: 'actual', label: 'Actual Observation' },
        { key: 'result', label: 'Result', options: ['Pending', 'Passed', 'Failed', 'Rework Required'] }, { key: 'remarks', label: 'Remarks' } ],
        note: 'Parameters come from the approved drawing / QAP – none are pre-filled.' },
    ],
    result: ['Pending', 'Passed', 'Failed', 'Rework Required'],
  },
  final: {
    type: 'final', label: 'Final Testing Report', short: 'Final Testing', prefix: 'FTR', source: 'New format (configurable) – tests and applicability taken from the job card (QAP)',
    sections: [
      { key: 'job', title: 'Job Information', layout: 'kv', half: true, fields: [
        kv('reportNumber', 'Report Number', 'number'), kv('customer', 'Customer', 'customer'), kv('soNo', 'Sales Order Number', 'soNo'), kv('jobCardNo', 'Job Card Number', 'jobId'),
        kv('product', 'Product / Assembly', 'description'), kv('quantity', 'Quantity', 'quantity'), kv('serialNo', 'Serial Number', 'serials'), kv('drawingNo', 'Drawing Number', 'drawingNo'),
        kv('qapNo', 'QAP Number and Revision', 'qapNo'), kv('testingDate', 'Testing Date', 'today') ] },
      { key: 'tests', title: 'Testing Checklist', layout: 'table', columns: [
        { key: 'test', label: 'Test Name' }, { key: 'applicability', label: 'Applicability', options: ['Required', 'Not Required'] }, { key: 'reference', label: 'Reference Specification' },
        { key: 'actual', label: 'Actual Observation / Result' }, { key: 'status', label: 'Status', options: ['Pending', 'In Progress', 'Passed', 'Failed', 'Not Required'] }, { key: 'remarks', label: 'Remarks' }, { key: 'inspector', label: 'Inspector' } ],
        note: 'Test pressure, duration and acceptance values are never pre-filled – enter them from the QAP.' },
    ],
  },
};

export const REPORT_TYPES = Object.keys(FORMATS);
export const REPORT_STATUS = ['Draft', 'Awaiting Review', 'Approved', 'Rejected', 'Rework Required', 'Ready for Submission', 'Submitted'];
export const MTC_STATUS = ['Awaiting MTC', 'Uploaded', 'Under Verification', 'Verified', 'Rejected', 'Linked to Job', 'Submitted to Customer'];
export const PACKAGE_STATUS = ['Preparation Pending', 'Documents Incomplete', 'Ready for Review', 'Approved for Submission', 'Submitted to Customer'];

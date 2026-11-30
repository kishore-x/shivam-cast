// Values printed on the real EJAnalysis report, job 14093 (from the screenshots Shivam Cast shared).
export const EXPECTED = {
  customer: 'Shivam Cast Products', report_date: '03.02.2025', job_quote: '14093', designed_by: 'Ashit Shah', design_no: 'A0071',
  joint_type: '(s) Single', analysis_condition: 'EJMA 10th EDITION', bellows_material: 'A240 tp 321', collar_material: 'A240 tp 321',
  bellows_id: 610, bellows_od: 673, thickness: 0.5, convolutions: 6, plies: 1, conv_height: 31.5, pitch: 16.67, active_length: 100.02,
  design_stress: 1407.19, elastic_modulus: 1976762, weld_efficiency: 100, live_length: 0, collar_thickness_pdf: 1.5, collar_width: 25,
  design_pressure: 1.033, design_temperature: 50, axial_compression: 35, axial_extension: 0, lateral: 0, angular: 0, torsion: 0, pre_extension: 0, pre_compression: 0,
  stress_s1: 157, stress_s1c: 158, stress_s2: 158, stress_s3: 33, stress_s4: 1679, stress_s34: 1711, stress_s5: 33, stress_s6: 1015, stress_total: 6246,
  cycle_life: 98182, cycle_life_allow: 7000, eq_axial_movement: 5.8336, eq_axial_allow: 7.84, thinning: 0.4879,
  axial_spring_rate: 6.7, torsional_spring_rate: 27583, eff_area: 323209, max_pressure_squirm: 2.53, psc: 10.86, psi: 2.53,
  lateral_spring_rate: null, angular_spring_rate: null, // printed as #DIV/0! – must come out Missing with a note
};

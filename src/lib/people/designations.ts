export const DESIGNATIONS = ["pastor", "elder", "minister", "deacon", "deaconess", "steward", "disciple"] as const;
export type Designation = (typeof DESIGNATIONS)[number];

export const DESIGNATION_LABEL: Record<Designation, string> = {
  pastor: "Pastor",
  elder: "Elder",
  minister: "Minister",
  deacon: "Deacon",
  deaconess: "Deaconess",
  steward: "Steward",
  disciple: "Disciple",
};

export function designationLabel(value: string | null | undefined): string | null {
  return value && value in DESIGNATION_LABEL ? DESIGNATION_LABEL[value as Designation] : null;
}

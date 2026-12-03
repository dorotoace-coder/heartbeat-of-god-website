/** Public installation identity. Each church uses its own deployment and database. */
export const workspaceBrand = {
  name: process.env.NEXT_PUBLIC_PULSE_NAME?.trim() || "HBG Pulse OS",
  location: process.env.NEXT_PUBLIC_PULSE_LOCATION?.trim() || "Akute",
  logo: process.env.NEXT_PUBLIC_PULSE_LOGO?.trim() || "/hbg-logo-premium.png",
  defaultCurrency: process.env.NEXT_PUBLIC_PULSE_CURRENCY === "CAD" ? "CAD" : "NGN",
};

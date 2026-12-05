import SiteFooter from "./site/Footer";
export default function Footer() {
  return <SiteFooter credit={<a href="https://lordicon.com/" target="_blank" rel="noopener noreferrer" className="text-xs text-white/60 underline underline-offset-4 hover:text-white">Icons by Lordicon.com</a>} />;
}

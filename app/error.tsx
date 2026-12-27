"use client";
import { Gate } from "@/components/Brand";
export default function ErrorPage({reset}:{reset:()=>void}){
  return <Gate><section className="narrow paper stack"><h1>We couldn’t load this page.</h1><p>Check your connection and try again.</p><button className="btn" onClick={reset}>Try again</button><a href="/">Return home</a></section></Gate>;
}

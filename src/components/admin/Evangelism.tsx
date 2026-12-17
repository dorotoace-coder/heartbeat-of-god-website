"use client";
import PulseHint from "./PulseHint";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Worker = { user_id: string; full_name: string };
type Contact = { invited:boolean; name: string; phone: string; address: string; permission:boolean; due:string; worker:string };
const empty = (): Contact => ({invited:false,name:"",phone:"",address:"",permission:false,due:"",worker:""});
const field = "block w-full rounded-lg border p-2";
export default function Evangelism() {
  const [rows,setRows] = useState<Contact[]>([]);
  const [workers,setWorkers] = useState<Worker[]>([]);
  const [visits,setVisits] = useState<{id:string;location:string;visit_date:string;people_reached:number}[]>([]);
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const [canGuide,setCanGuide] = useState(false);
  const [revision,refresh] = useState(0);
  const visitId = useRef<string|null>(null);
  useEffect(() => {
    let active=true;
    async function load() {
      const [team, history, access] = await Promise.all([
        supabase.from("outreach_workers").select("user_id,full_name").in("team_access",["followup","both"]).order("full_name"),
        supabase.from("outreach_visits").select("id,location,visit_date,people_reached").order("visit_date",{ascending:false}).limit(30),
        supabase.rpc("staff_workspace")
      ]);
      if(!active) return;
      setCanGuide(!access.error && (access.data === "pastor" || access.data === "evangelism"));
      if(team.error || history.error || access.error) {setStatus("Outreach records could not load. Refresh to retry."); return;}
      setWorkers(team.data); setVisits(history.data);
    }
    void load(); return ()=>{active=false;};
  },[revision]);
  function edit(index:number,change:Partial<Contact>) {
    setRows(list=>list.map((r,i)=>i===index?{...r,...change}:r));
  }
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=e.currentTarget, data=new FormData(form);
    if(rows.length>Number(data.get("reached"))) {setStatus("Total reached must include everyone listed.");return;}
    visitId.current ??= crypto.randomUUID();
    setBusy(true);
    try {
      const r=await supabase.rpc("record_outreach",{p_id:visitId.current,p_date:data.get("date"),p_location:data.get("location"),p_reached:Number(data.get("reached")),p_contacts:rows.map(c=>({...c,due:c.due||null,worker:c.worker||null}))});
      if(r.error) throw r.error;
      form.reset(); setRows([]); visitId.current=null; refresh(n=>n+1); setStatus("Visit saved.");
    } catch {setStatus("Could not confirm the save. Review the form and retry.");} finally {setBusy(false);}
  }
  async function importSheet(file:File) {
    if(file.size>500000){setStatus("Choose a smaller spreadsheet export.");return;}
    const lines=(await file.text()).replace(/^\uFEFF/,"").trim().split(/\r?\n/);
    if(lines.shift()?.trim().toLowerCase()!=="name\tphone\taddress"){setStatus("Use the three column headers: name, phone, address. Export as tab-separated text.");return;}
    const items=lines.filter(Boolean).map(line=>line.split("\t"));
    if(items.some(c=>c.length!==3 || !c[0].trim())) {setStatus("Each row needs three columns and a name.");return;}
    setRows(list=>[...list,...items.map(([name,phone,address])=>({...empty(),name,phone,address}))]);
    setStatus("Review the imported rows and confirm contact permission before saving.");
  }
  return <section data-h-tutorial={canGuide ? "Evangelism" : undefined} className="grid gap-5 rounded-3xl bg-pulse-50 p-4 text-slate-950 sm:p-7">
    <header className="rounded-2xl bg-pulse-900 p-6 text-white">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-pulse-gold">Win · Build · Send</p>
      <div className="flex min-w-0 items-center gap-1">
        <h2 className="mt-2 font-serif text-3xl">Evangelism</h2>
        <PulseHint label="Evangelism">Record a visit here. With permission, choose a Follow-up worker and a date for the next conversation.</PulseHint>
      </div><Link href="/partnership?area=salvation-challenge" className="mt-3 inline-flex min-h-11 items-center text-sm text-white underline">Salvation Challenge partnership</Link>
      <p className="mt-2 max-w-xl text-sm text-pulse-100">Prepare, record a visit, and make sure each promised follow-up reaches a person.</p>
    </header>
    <details className="rounded-2xl border border-pulse-100 bg-white p-5"><summary data-h-step="Ask if the person would like to talk. Listen first and respect their answer." className="cursor-pointer font-semibold">A simple guide to sharing Christ</summary>
      <ol className="list-decimal space-y-2 py-3 pl-6"><li>Ask permission: “Could I share briefly what my faith in Jesus means to me?” Listen to their answer.</li>
      <li>Read John 3:16 together. Ask, “What stands out to you about how God loves the world?”</li>
      <li>Use 1 Corinthians 15:3–4 to explain Christ’s death and resurrection. Share a short example from your own life.</li>
      <li>Ask, “Would you like to trust Christ or talk about a question first?” Offer prayer if they wish. Ask separately whether they would welcome another conversation.</li></ol></details>
    <form onSubmit={save} className="rounded-2xl border border-pulse-100 bg-white p-5"><fieldset disabled={busy} className="grid gap-3"><legend className="text-lg font-semibold">Record an outreach visit</legend>
      <label>Date<input data-h-task="visit" data-h-step="Record the visit date, location and total number of people reached." className={field} type="date" name="date" required/></label>
      <label>Where you went<input className={field} name="location" maxLength={200} required/></label>
      <label>People you spoke with, including unnamed visitors<input className={field} type="number" name="reached" min={rows.length} required/></label>
      <details><summary>Import paper records from a spreadsheet</summary><p>Use three columns named name, phone, address. Export as tab-separated text, then review each row below.</p>
      <input type="file" accept=".tsv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f) void importSheet(f);e.target.value="";}}/></details>
      {rows.map((r,i)=><fieldset className="grid gap-2 rounded-lg border p-3" key={i}><legend>Person {i+1}</legend>
        <label>Name<input className={field} value={r.name} required onChange={e=>edit(i,{name:e.target.value})}/></label>
        <label><input type="checkbox" checked={r.invited} onChange={e=>edit(i,{invited:e.target.checked})}/> Invited this person to trust Christ</label>
        <label><input type="checkbox" checked={r.permission} required={!!(r.phone||r.address||r.due)} onChange={e=>edit(i,{permission:e.target.checked})}/> Agreed to share contact details for follow-up</label>
        <label>Phone (optional)<input className={field} type="tel" value={r.phone} onChange={e=>edit(i,{phone:e.target.value})}/></label>
        <label>Address (optional)<input className={field} value={r.address} onChange={e=>edit(i,{address:e.target.value})}/></label>
        <label>Follow-up date (optional)<input className={field} type="date" value={r.due} onChange={e=>edit(i,{due:e.target.value,worker:e.target.value?r.worker:""})}/></label>
        {r.due && <label>Follow-up worker<select className={field} value={r.worker} required onChange={e=>edit(i,{worker:e.target.value})}><option value="">{workers.length ? "Choose a worker" : "Ask your pastor to assign a Follow-up worker"}</option>{workers.map(w=><option key={w.user_id} value={w.user_id}>{w.full_name}</option>)}</select></label>}
        <button type="button" onClick={()=>setRows(list=>list.filter((_,j)=>i!==j))}>Remove from draft</button>
      </fieldset>)}
      <button data-h-step="Ask permission before recording contact details. For a promised follow-up, choose a date and a worker." className="rounded-lg border border-pulse-800 px-4 py-3 text-pulse-900" type="button" onClick={()=>setRows(list=>[...list,empty()])}>Add a person</button><button data-h-step="Check the details and save once. Look for the visit under Recent visits." className="rounded-lg bg-pulse-900 p-3 font-semibold text-white">Save visit</button>
    </fieldset></form><p role="status">{status}</p>
    <h3 data-h-step="Check your saved visit here. The Follow-up team handles assigned conversations." className="text-lg font-semibold">Recent visits</h3>{!visits.length && <p>No visits recorded yet.</p>}{visits.map(v=><p className="rounded-xl bg-white p-3" key={v.id}>{v.visit_date} · {v.location} · {v.people_reached} reached</p>)}
  </section>;
}

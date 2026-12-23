'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, type DiseaseRow } from '@/lib/api';
import { DOCTORS_CHANGED } from '@/components/Nav';
import { useSession } from '@/lib/session';

interface Doctor {
  id: number; full_name: string; email: string; bmdc_no: string; specialty: string | null;
  role: 'doctor' | 'admin'; status: 'pending' | 'approved' | 'rejected';
}

export default function AdminPage() {
  const { user } = useSession();
  if (user?.role !== 'admin') {
    return <p className="px-6 py-16 text-center text-sm text-slate-500">Administrator access only.</p>;
  }
  return (
    <div className="page mx-auto max-w-6xl space-y-8 px-6 pb-8 pt-12">
      <h1 className="h-page">Admin</h1>
      <Doctors />
      <NewArticle />
    </div>
  );
}

function Doctors() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.get<{ doctors: Doctor[] }>('/admin/doctors')
      .then((r) => setDoctors(r.doctors)).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [load]);

  async function setStatus(id: number, status: 'approved' | 'rejected') {
    setError('');
    try { await api.post(`/admin/doctors/${id}/status`, { status }); load(); window.dispatchEvent(new Event(DOCTORS_CHANGED)); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <section className="card overflow-hidden">
      <div className="card-head"><h2 className="card-title">Doctors</h2></div>
      {error && <p role="alert" className="px-5 pt-4 text-sm text-critical-fg">{error}</p>}
      <div className="overflow-x-auto">
        <table className="table-stack table-stack-actions w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="th">Name</th><th className="th">BMDC</th><th className="th">Specialty</th>
              <th className="th">Status</th><th className="th" />
            </tr>
          </thead>
          <tbody>
            {doctors.map((d) => (
              <tr key={d.id} className="border-b border-slate-100 last:border-0">
                <td className="td"><div className="font-medium">{d.full_name}</div><div className="text-slate-500">{d.email}</div></td>
                <td className={`td tabular ${d.bmdc_no ? '' : 'max-sm:hidden'}`}><span className="text-slate-500 sm:hidden">BMDC </span>{d.bmdc_no || '—'}</td>
                <td className={`td ${d.specialty ? '' : 'max-sm:hidden'}`}>{d.specialty ?? '—'}</td>
                <td className="td">{d.role === 'admin' ? 'Administrator' : d.status}</td>
                <td className="td flex gap-2 whitespace-nowrap sm:justify-end">
                  {d.role === 'doctor' && d.status !== 'approved' && (
                    <button type="button" className="btn-primary px-3 py-1 text-xs" onClick={() => void setStatus(d.id, 'approved')}>Approve</button>
                  )}
                  {d.role === 'doctor' && d.status !== 'rejected' && (
                    <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={() => void setStatus(d.id, 'rejected')}>
                      {d.status === 'approved' ? 'Remove access' : 'Reject'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const EMPTY = { title: '', body: '', source: '', author: '' };

function NewArticle() {
  const [q, setQ] = useState('');
  const [matches, setMatches] = useState<DiseaseRow[]>([]);
  const [disease, setDisease] = useState('');
  const [kind, setKind] = useState<'article' | 'deep_study'>('article');
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api.get<{ results: DiseaseRow[] }>(`/diseases?limit=50&q=${encodeURIComponent(q.trim())}`)
        .then((r) => { setMatches(r.results); setDisease(String(r.results[0]?.id ?? '')); })
        .catch(() => setMatches([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      await api.post('/admin/articles', { ...form, kind, indication_id: Number(disease) });
      setForm(EMPTY);
      setMessage({ ok: true, text: 'Published on the disease page.' });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  }

  const bind = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <section className="card overflow-hidden">
      <div className="card-head"><h2 className="card-title">Add an article</h2></div>
      <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2">
        <label className="block text-sm font-medium">Find disease
          <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">Disease
          <select className="input mt-1" value={disease} onChange={(e) => setDisease(e.target.value)} required>
            {matches.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">Title<input className="input mt-1" required {...bind('title')} /></label>
        <label className="block text-sm font-medium">Type
          <select className="input mt-1" value={kind} onChange={(e) => setKind(e.target.value as 'article' | 'deep_study')}>
            <option value="article">Article</option>
            <option value="deep_study">Deep study</option>
          </select>
        </label>
        <label className="block text-sm font-medium sm:col-span-2">Text (Markdown)
          <textarea className="input mt-1 min-h-48" required {...bind('body')} />
        </label>
        <label className="block text-sm font-medium">Author or reviewing doctor<input className="input mt-1" required {...bind('author')} /></label>
        <label className="block text-sm font-medium">Source<input className="input mt-1" required {...bind('source')} /></label>
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" className="btn-primary">Publish</button>
          {message && <p role="status" className={`text-sm ${message.ok ? 'text-safe-fg' : 'text-critical-fg'}`}>{message.text}</p>}
        </div>
      </form>
    </section>
  );
}

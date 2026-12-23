'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const FIELDS = [
  { key: 'full_name', label: 'Full name', type: 'text', autoComplete: 'name' },
  { key: 'bmdc_no', label: 'BMDC registration number', type: 'text', autoComplete: 'off' },
  { key: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { key: 'password', label: 'Password (at least 8 characters)', type: 'password', autoComplete: 'new-password' },
] as const;

export default function RegisterPage() {
  const [form, setForm] = useState({ full_name: '', bmdc_no: '', email: '', password: '' });
  const [specialty, setSpecialty] = useState('');
  const [specialties, setSpecialties] = useState<Array<{ id: number; name: string }>>([]);
  const [error, setError] = useState('');
  const [state, setState] = useState<'editing' | 'busy' | 'done'>('editing');

  useEffect(() => {
    api.get<{ specialties: Array<{ id: number; name: string }> }>('/auth/specialties')
      .then((r) => setSpecialties(r.specialties)).catch(() => setSpecialties([]));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('busy'); setError('');
    try {
      await api.post('/auth/register', { ...form, specialty_id: specialty ? Number(specialty) : null });
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
      setState('editing');
    }
  }

  if (state === 'done') {
    return (
      <div className="mx-auto max-w-md px-6 py-20 text-center">
        <h1 className="h-section">Registration received</h1>
        <p className="mt-2 text-sm text-slate-500">
          You can sign in once an administrator has checked your BMDC number.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-6 py-14">
      <h1 className="h-page mb-6">Register as a doctor</h1>
      <form onSubmit={submit} className="card space-y-4 p-6">
        {FIELDS.map((f) => (
          <label key={f.key} className="block text-sm font-medium">
            {f.label}
            <input
              className="input mt-1" type={f.type} autoComplete={f.autoComplete} required
              minLength={f.key === 'password' ? 8 : undefined}
              value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
            />
          </label>
        ))}
        <label className="block text-sm font-medium">
          Specialty
          <select className="input mt-1" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
            <option value="">Not specified</option>
            {specialties.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-critical-fg">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={state === 'busy'}>
          {state === 'busy' ? 'Sending…' : 'Register'}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-500">
        Already registered? <Link href="/login" className="link">Sign in</Link>
      </p>
    </div>
  );
}

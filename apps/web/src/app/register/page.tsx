'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { PasswordInput } from '@/components/PasswordInput';

const FIELDS = [
  { key: 'full_name', label: 'Full name', type: 'text', autoComplete: 'name' },
  { key: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
] as const;

export default function RegisterPage() {
  const [form, setForm] = useState({ full_name: '', email: '', password: '' });
  const [role, setRole] = useState<'doctor' | 'admin'>('doctor');
  const [bmdc, setBmdc] = useState('');
  const [adminCode, setAdminCode] = useState('');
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
      await api.post('/auth/register', {
        ...form,
        role,
        ...(role === 'admin'
          ? { admin_code: adminCode }
          : { bmdc_no: bmdc, specialty_id: specialty ? Number(specialty) : null }),
      });
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
      setState('editing');
    }
  }

  if (state === 'done') {
    return (
      <div className="mx-auto max-w-md px-6 py-20 text-center">
        <h1 className="h-section">{role === 'admin' ? 'Administrator account created' : 'Registration received'}</h1>
        <p className="mt-2 text-sm text-slate-500">
          {role === 'admin'
            ? 'You can sign in now.'
            : 'You can sign in once an administrator has checked your BMDC number.'}
        </p>
        {role === 'admin' && <Link href="/login" className="btn-primary mt-6">Sign in</Link>}
      </div>
    );
  }

  return (
    <div className="page mx-auto max-w-md px-6 pb-8 pt-14">
      <h1 className="h-page mb-6">Register</h1>
      <form onSubmit={submit} className="card space-y-4 p-6">
        <fieldset>
          <legend className="text-sm font-medium">Account type</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {([['doctor', 'Doctor'], ['admin', 'Administrator']] as const).map(([value, label]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                  role === value ? 'border-navy-600 bg-navy-50 text-navy-700' : 'border-slate-300'
                }`}
              >
                <input
                  type="radio" name="role" value={value} className="accent-navy-600"
                  checked={role === value} onChange={() => { setRole(value); setError(''); }}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {FIELDS.map((f) => (
          <label key={f.key} className="block text-sm font-medium">
            {f.label}
            <input
              className="input mt-1" type={f.type} autoComplete={f.autoComplete} required
              value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
            />
          </label>
        ))}
        <label className="block text-sm font-medium">
          Password (at least 8 characters)
          <PasswordInput
            autoComplete="new-password" required minLength={8}
            value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </label>
        {role === 'admin' ? (
          <label className="block text-sm font-medium">
            Administrator code
            <PasswordInput
              autoComplete="off" required
              value={adminCode} onChange={(e) => setAdminCode(e.target.value)}
            />
          </label>
        ) : (
          <>
            <label className="block text-sm font-medium">
              BMDC registration number
              <input className="input mt-1" autoComplete="off" required
                value={bmdc} onChange={(e) => setBmdc(e.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              Specialty
              <select className="input mt-1" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
                <option value="">Not specified</option>
                {specialties.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </>
        )}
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

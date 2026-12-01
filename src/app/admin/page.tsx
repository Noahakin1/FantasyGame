import { notFound } from 'next/navigation';
import { Admin } from '@/components/admin';
export const dynamic = 'force-dynamic';
export default function AdminPage() { if (process.env.NODE_ENV !== 'development') notFound(); return <Admin/>; }

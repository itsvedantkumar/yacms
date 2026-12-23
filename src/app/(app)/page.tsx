import Form from 'next/form';
import Link from 'next/link';
import { requireUser } from '@/auth/session';
import { Button } from '@/components/button';
import { inputClass } from '@/components/input-class';
import { HomeNumbers } from './home-numbers';
import { homeJobs, type Job } from './nav';

export default async function HomePage() {
  const user = await requireUser();
  return (
    <div className="mx-auto max-w-[936px] pt-2 md:pt-9">
      <Form action="/patients" role="search">
        <h1 className="mb-3 md:mb-4">
          <label htmlFor="find">Find a patient</label>
        </h1>
        <div className="flex gap-2">
          <input
            id="find"
            name="q"
            type="search"
            required
            minLength={2}
            maxLength={60}
            autoComplete="off"
            placeholder="Name, phone or patient ID"
            className={`${inputClass} min-h-14 flex-1 md:min-h-16 md:px-5 md:text-[20px]`}
          />
          <Button type="submit" className="px-[18px] md:px-8">
            Search
          </Button>
        </div>
      </Form>
      {/* A desk comes here to start a job; the owner mostly to see how the day goes. */}
      <div className="my-6 flex flex-col gap-6 md:my-10 md:gap-8">
        {user.role === 'owner' && <HomeNumbers actor={user} />}
        <JobButtons jobs={homeJobs(user)} />
        {user.role !== 'owner' && <HomeNumbers actor={user} />}
      </div>
    </div>
  );
}

function JobButtons({ jobs }: { jobs: Job[] }) {
  // Three in a row, and bigger ones on top when that does not come out even.
  const wideCount = [0, 4, 2][jobs.length % 3]!;
  return (
    <nav aria-label="Jobs" className="grid gap-2 md:grid-cols-6 md:gap-3">
      {jobs.map(({ href, title, text }, i) => (
        <Link
          key={href}
          href={href}
          className={`flex min-h-[76px] flex-col justify-center rounded-[10px] border px-4 py-2.5 md:min-h-[104px] md:px-5 md:py-4 ${
            i < wideCount ? 'md:col-span-3' : 'md:col-span-2'
          } ${
            i === 0
              ? 'border-accent bg-accent text-white hover:bg-accent-dark'
              : 'border-edge bg-white hover:border-accent'
          }`}
        >
          <span className="text-[18px]/[26px] font-[650] md:text-[20px]/7">{title}</span>
          <span className={`text-small ${i === 0 ? '' : 'text-quiet'}`}>{text}</span>
        </Link>
      ))}
    </nav>
  );
}

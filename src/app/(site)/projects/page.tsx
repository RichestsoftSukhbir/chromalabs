import { redirect } from 'next/navigation';

// Projects now live in the Library module of the studio.
export default function ProjectsPage() {
  redirect('/editor');
}

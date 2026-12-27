import { Account } from "@/components/Account";
export const metadata={title:"Account"};
export default async function Page({searchParams}:{searchParams:Promise<{billing?:string}>}){
  return <Account billingError={!!(await searchParams).billing}/>;
}

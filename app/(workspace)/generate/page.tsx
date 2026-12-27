import { Composer } from "@/components/Composer";
export const metadata = {title:"New set"};
export default async function Generate({searchParams}:{searchParams:Promise<{skill?:string;mix?:string;choose?:string}>}){
  const params=await searchParams;
  return <Composer initial={params.skill} mixed={!!params.mix} choose={!!params.choose}/>;
}

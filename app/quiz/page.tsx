import { Practice } from "@/components/Practice";
export const metadata={title:"Practice quiz",robots:{index:false}};
export default async function Quiz({searchParams}:{searchParams:Promise<{bank?:string;token?:string}>}){
  const {bank,token}=await searchParams;
  return <Practice id={bank||""} token={token}/>;
}

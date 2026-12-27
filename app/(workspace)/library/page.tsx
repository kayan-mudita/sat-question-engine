import { Library } from "@/components/Library";
export const metadata={title:"My sets"};
export default async function Sets({searchParams}:{searchParams:Promise<{id?:string;saved?:string}>}){
  const {id,saved}=await searchParams;
  return <Library id={id} saved={!!saved}/>;
}

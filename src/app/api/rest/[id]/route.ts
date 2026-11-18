import { getAuth } from "@/lib/auth";
import { privateError, privateJson } from "@/lib/api-request";
import { restIsActive } from "@/lib/push-service";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const session=await getAuth().api.getSession({headers:request.headers});
    if(!session)return privateJson({active:false},401);
    const {id}=await params;
    return privateJson({active:id.length<=100&&await restIsActive(session.user.id,id)});
  }catch(error){return privateError(error);}
}

export const yearlyNoticeLead=30*86400;

export async function createMailJob(binding,id,params){
  try{
    await binding.create({id,params});
  }catch(error){
    // Webhook redelivery and user retries may attempt to register the same job.
    if(!error?.message?.includes('(instance.already_exists)'))throw error;
  }
}

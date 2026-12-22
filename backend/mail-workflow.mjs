import {WorkflowEntrypoint} from 'cloudflare:workers';
import {yearlyNoticeLead} from './mail-jobs.mjs';
import {deliverYearlyReminder} from './stripe-subscriptions.mjs';
import {getWithdrawalMailState, retryWithdrawalMail} from './contact.mjs';

const transient={retries:{limit:5,delay:'15 minutes',backoff:'exponential'},timeout:'2 minutes'};

export class VocalTunerMailWorkflow extends WorkflowEntrypoint {
  async run(event,step){
    const task=event.payload;
    if(task.kind==='yearly-renewal'){
      if(!/^sub_[A-Za-z0-9]+$/.test(task.subscription)||!Number.isSafeInteger(task.end))return;
      const sendAt=(task.end-yearlyNoticeLead)*1000;
      if(sendAt>Date.now())await step.sleepUntil('Wait until 30 days before renewal',sendAt);
      await step.do('Verify the current renewal and send once',transient,async()=>{
        if(!await deliverYearlyReminder(this.env,task.subscription,task.end)){
          throw Error('Yearly reminder delivery can be retried');
        }
      });
    }else if(task.kind==='withdrawal-receipt'){
      if(!/^msg_[a-f0-9]{16}$/.test(task.messageId))return;
      for(let round=1;round<=7;round++){
        const state=await step.do('Read withdrawal receipt status '+round,transient,
          ()=>getWithdrawalMailState(this.env.DB,task.messageId));
        if(state.acknowledgement!=='pending')return;
        if(state.nextTry>Date.now())await step.sleepUntil('Wait before receipt retry '+round,state.nextTry);
        await step.do('Retry withdrawal receipt '+round,transient,
          ()=>retryWithdrawalMail(this.env,task.messageId));
      }
    }
  }
}

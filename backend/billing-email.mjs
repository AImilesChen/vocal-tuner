import offer from '../lib/review-offer-contract.json' with {type:'json'};

const from='support@vocaltuner.net';
const account='https://vocaltuner.net/account/';
const money=cents=>'US$'+(cents/100).toFixed(2);
const date=seconds=>new Date(seconds*1000).toLocaleString('en-US',{
  month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'UTC'
})+' UTC';
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function billingEmail(to,{kind,tier,amount,end,scheduled=false,partial=false},now){
  const plan=offer.tiers[tier];
  if(!plan||!Number.isSafeInteger(amount)||amount<0)throw Error('Invalid billing notice');
  const name=plan.period==='year'?'Pro Yearly':'Pro Monthly';
  const price=money(Math.round(plan.priceUsd*100));
  const renewal='Your subscription renews automatically at '+price+' per '+plan.period+', including applicable tax.';
  const manage='To stop renewal, open My account and select Manage billing before the next payment.';
  let subject,heading,summary,lines,action='View my account';
  if(kind==='welcome'){
    subject='Your Vocal Tuner '+name+' subscription is active';
    heading='Welcome to Pro';
    summary=name+' · '+money(amount)+' paid';
    lines=['You can now save practice sessions, compare takes across days and export PDF reports.',
      scheduled?'Renewal is off. Your paid access ends on '+date(end)+'.':
        renewal+' Your next payment is scheduled for '+date(end)+'.',
      ...(scheduled?[]:[manage])];
  }else if(kind==='renewal'){
    subject='Your Vocal Tuner subscription renews on '+date(end).split(',')[0];
    heading='Upcoming renewal';
    summary=name+' · '+money(amount)+' on '+date(end);
    const charge=amount===0?'Your current invoice preview shows no payment due this cycle.':
      'We’ll charge your saved payment method. No action is needed to keep Pro.';
    lines=[renewal,charge,manage];
    action='Manage subscription';
  }else if(kind==='cancellation'){
    subject='Vocal Tuner '+name+' renewal is off';
    heading='Renewal canceled';
    summary=name+' · No further renewals';
    lines=['This subscription will not renew.',end>now?'Your Pro access continues until '+date(end)+'. Download any reports you want to keep before then.':
      'This subscription has ended. You can still use the free pitch tuner and vocal range test.'];
  }else if(kind==='refund'){
    subject='Vocal Tuner '+(partial?'partial ':'')+'refund issued · '+money(amount);
    heading=partial?'Partial refund issued':'Refund issued';
    summary=name+' · '+money(amount)+' refunded';
    lines=['We’ve issued this refund to the original payment method. Your bank may take time to show the credit.',
      'This notice covers the refund only. Check your subscription status in My account.'];
  }else throw Error('Unknown billing notice');
  const footer='Questions? Reply to this email or write to '+from+'.';
  const text=['Vocal Tuner',heading,summary,...lines,action+' — '+account,footer].join('\n\n');
  const html=`<!doctype html><html lang="en"><body style="margin:0;background:#0b1017;color:#f6fafb;font:16px/1.6 Arial,sans-serif">
  <div style="max-width:520px;padding:30px 22px;margin:auto;background:#101c28;color:#f6fafb">
    <strong style="color:#70f5cd;font-size:18px">Vocal Tuner</strong>
    <h1 style="font-size:28px;line-height:1.2;margin:24px 0 12px">${escape(heading)}</h1>
    <p style="color:#70f5cd;font-weight:bold">${escape(summary)}</p>
    ${lines.map(line=>'<p style="color:#d4dfe9">'+escape(line)+'</p>').join('')}
    <a href="${account}" style="display:inline-block;padding:12px 20px;border-radius:9px;color:#08211b;background:#70f5cd;font-weight:bold;text-decoration:none">${action}</a>
    <p style="margin:26px 0 0;border-top:1px solid #344454;padding-top:16px;color:#c3cfda;font-size:14px">Questions? Reply to this email or write to <a style="color:#70f5cd" href="mailto:${from}">${from}</a>.</p>
  </div></body></html>`;
  return {from:{email:from,name:'Vocal Tuner'},replyTo:from,to,subject,text,html};
}

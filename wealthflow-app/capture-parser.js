/* WealthFlow phone auto-log: turns a bank or e-wallet notification into a suggested
   transaction. It only suggests; the user confirms every item in the app.
   Wording differs between banks and changes over time, so every rule here is a
   best guess. Unknown wording still shows up in the inbox for manual review. */
(function(root){
  'use strict';
  const AMOUNT=/(?:RM|MYR)\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/gi;
  const BALANCE_BEFORE=/(?:bal(?:ance)?|baki|available|limit|had)\W{0,3}(?:\w+\W{1,3}){0,2}$/i;
  // Words that mean money came IN, or went OUT. The earliest match in the text wins.
  const INCOME=/\b(received|receive|credited|deposit(?:ed)?|refund(?:ed)?|cashback|cash back|incoming|sent you|transferred to you|top[- ]?up received|salary|gaji|terima(?!\s+kasih)|diterima|masuk|dikreditkan|kredit)\b/i;
  const EXPENSE=/\b(you(?:'ve| have)? transferred|paid|pay|payment|spent|spend|debited|deducted|purchase[ds]?|charged|withdrawn|withdrawal|sent|transfer(?:red)? to|duitnow to|card transaction|transaction at|txn at|bayar|bayaran|dibayar|pembelian|ditolak|pengeluaran)\b/i;
  // The payment did not happen. In Malay "ditolak dari(pada)" means deducted from; on its
  // own "ditolak" usually means rejected.
  const FAILED=/\b(declined|unsuccessful|not successful|failed|rejected|cancelled|canceled|could not be (?:completed|processed)|insufficient (?:balance|funds?)|gagal|tidak berjaya|dibatalkan|ditolak(?!\s+(?:dari|daripada|from)\b))\b/i;
  // "Payment received", "DuitNow payment of RM80 received": money in, although the first
  // word sounds like money out. Must stay in one sentence, not name a recipient first, and
  // not be a shop confirming that it received the user's payment.
  const PAYMENT_IN=/\b(?:payments?|transfers?|duitnow|funds?|money|bayaran|pindahan)\b(?:(?![.!?]\s|\b(?:to|kepada|paid|sent|debited|has)\b).){0,40}?\b(?:received|diterima)\b(?!\s+(?:by|oleh)\b)/i;
  const PAYMENT_ACK=/\b(?:your (?:\w+ )?payment|bayaran anda|thank you|thanks|terima kasih)\b/i;
  // "Spend RM50 and get RM5 cashback" is an advert, not a payment.
  const PROMO=/\b(?:spend|belanja)\b.{0,60}\b(?:get|earn|win|enjoy|dapat|menang)\b/i;
  // Known apps. Package names and labels are guesses; matching is by substring.
  const SOURCES=[
    [/maybank|mae\b|m2u|maybank2u/i,'Maybank'],
    [/touch ?'?n ?go|tng|tngdigital/i,'TNG'],
    [/grab/i,'Grab'],
    [/cimb|octo/i,'CIMB'],
    [/public ?bank|pbe|pb engage|mypb/i,'Public Bank'],
    [/rhb/i,'RHB'],
    [/hong ?leong|hlb/i,'Hong Leong'],
    [/ambank|amonline/i,'AmBank'],
    [/bank ?islam|\bbimb\b|go by/i,'Bank Islam'],
    [/bank ?rakyat|irakyat/i,'Bank Rakyat'],
    [/\bbsn\b/i,'BSN'],
    [/gx ?bank|gxbank/i,'GXBank'],
    [/aeon ?bank/i,'AEON Bank'],
    [/\bryt\b/i,'Ryt'],
    [/boost/i,'Boost'],
    [/shopee/i,'ShopeePay'],
    [/bigpay/i,'BigPay'],
    [/alliance/i,'Alliance'],
    [/\buob\b/i,'UOB'],
    [/ocbc/i,'OCBC'],
    [/hsbc/i,'HSBC'],
    [/affin/i,'Affin'],
    [/agro/i,'Agrobank'],
    [/muamalat/i,'Muamalat']
  ];
  const CATEGORY_RULES=[
    ['Food & Drinks',/grab ?food|foodpanda|shopeefood|mcd|mcdonald|kfc|domino|pizza|starbucks|tealive|zus|kopi|coffee|cafe|caf[eé]|restoran|restaurant|nasi|mamak|bakery|chatime|secret recipe|subway|texas|marrybrown|oldtown|food|makan/i],
    ['Groceries',/lotus|tesco|aeon(?! bank)|mydin|giant|jaya grocer|village grocer|99 ?speedmart|speedmart|econsave|nsk|hero market|grocer|pasar|mart\b|kk super|7-?eleven|family ?mart/i],
    ['Transport',/grab(?! ?food)|petronas|shell|petron|caltex|\bbhp\b|parking|parkir|toll|plus mal|rapid ?kl|\blrt\b|\bmrt\b|ktm|airasia ride|maxim|indrive|setel/i],
    ['Bills & Utilities',/\btnb\b|tenaga|unifi|tm ?net|maxis|celcom|\bdigi\b|u ?mobile|yes 4g|air selangor|syabas|indah water|astro|time dotcom|ranhill|sesb|cukai|lhdn|jompay/i],
    ['Subscriptions',/netflix|spotify|youtube|apple\.com|itunes|google|disney|icloud|chatgpt|openai|anthropic|claude|canva|adobe|microsoft|viu|iqiyi/i],
    ['Shopping',/shopee(?!food| ?pay)|lazada|tiktok shop|zalora|uniqlo|ikea|mr\.? ?diy|watson|guardian|sephora|h&m|zara|decathlon|harvey norman|senheng|courts/i],
    ['Health',/clinic|klinik|hospital|pharmacy|farmasi|caring|alpro|dental|medic/i],
    ['Entertainment',/\bgsc\b|tgv|mbo|cinema|steam|playstation|nintendo|ticket/i],
    ['Travel',/airasia(?! ride)|malaysia airlines|batik|firefly|agoda|booking\.com|airbnb|hotel|trip\.com|traveloka|klook/i]
  ];
  function sourceLabel(source){const s=String(source||'');for(const [re,label] of SOURCES)if(re.test(s))return label;return '';}
  function findAmount(text){
    AMOUNT.lastIndex=0;let m,first=null;
    while((m=AMOUNT.exec(text))){
      const value=Number(m[1].replace(/,/g,''));
      if(!Number.isFinite(value)||value<=0)continue;
      if(first===null)first={value,index:m.index,end:m.index+m[0].length};
      if(!BALANCE_BEFORE.test(text.slice(Math.max(0,m.index-30),m.index)))return {value,index:m.index,end:m.index+m[0].length};
    }
    return first;
  }
  function direction(text){
    const i=text.search(INCOME),e=text.search(EXPENSE);
    if(FAILED.test(text)||PROMO.test(text))return {type:i>=0&&(e<0||i<e)?'income':'expense',sure:false};
    if(/\breceived your (?:\w+ )?payment\b/i.test(text))return {type:'expense',sure:true};
    if(PAYMENT_IN.test(text)&&!PAYMENT_ACK.test(text))return {type:'income',sure:true};
    if(i<0&&e<0)return {type:'expense',sure:false};
    if(i<0)return {type:'expense',sure:true};
    if(e<0)return {type:'income',sure:true};
    return {type:i<e?'income':'expense',sure:true};
  }
  function findParty(text,amount,type){
    const after=amount?text.slice(amount.end):text;
    const before=amount?text.slice(0,amount.index):'';
    const words=type==='income'?'from|daripada|by|oleh':'at|to|@|kepada|di|for merchant|merchant';
    const re=new RegExp('(?:^|\\s)(?:'+words+')\\s*:?\\s+["\']?([A-Za-z0-9][A-Za-z0-9&\'.()\\-* /]{1,48}?)["\']?(?=\\s+(?:on|for|via|using|with|ref|reference|at|from|to|dated|dgn|pada|untuk|was|is|has|have|approved|successful|succeeded|completed|declined|failed|unsuccessful|rejected|cancelled|gagal|ditolak|berjaya|telah)\\b|\\s*[.,;!:|]|\\s+\\d{1,2}[/-]|$)','i');
    let m=after.match(re)||before.match(re)||text.match(re);
    if(!m){const merchant=text.match(/merchant\s*:?\s*([A-Za-z0-9][A-Za-z0-9&'.\- *]{1,40})/i);if(merchant)m=merchant;}
    if(!m)return '';
    let party=m[1].replace(/\s+/g,' ').trim().replace(/[.\-*\s]+$/,'');
    if(/^(your|you|the|a|an|account|acc|a\/c|card|ewallet|e-wallet|wallet)\b/i.test(party))return '';
    return party.slice(0,48);
  }
  function guessCategory(type,text,party){
    if(type==='income'){if(/salary|gaji|payroll/i.test(text))return 'Salary';if(/cashback|cash back|rebate|refund/i.test(text))return 'Other';return 'Other';}
    const hay=(party+' '+text);
    for(const [category,re] of CATEGORY_RULES)if(re.test(party))return category;
    for(const [category,re] of CATEGORY_RULES)if(re.test(hay))return category;
    return 'Other';
  }
  function parseCapture(item){
    const text=String(item?.message||'').replace(/\s+/g,' ').trim();
    const amount=findAmount(text);
    const dir=direction(text);
    const party=findParty(text,amount,dir.type);
    const category=guessCategory(dir.type,text,party);
    const source=String(item?.source||'').trim();
    return {
      amount:amount?amount.value:null,
      type:dir.type,
      party,
      category,
      sourceLabel:sourceLabel(source)||sourceLabel(text),
      confident:!!(amount&&dir.sure),
      failed:FAILED.test(text),
      note:(party?(dir.type==='income'?'From ':'')+party:(source||'Phone notification')).slice(0,140)
    };
  }
  // A short, stable key for remembering the category a user picks for a merchant.
  function partyKey(party){return String(party||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().slice(0,40);}
  // Words that suggest money moved between the user's own accounts.
  const TRANSFER_HINT=/\b(top[- ]?up|reload|tambah nilai|transfer(?:red)?|duitnow|fund transfer|pindahan|wallet)\b/i;
  // Pairs a money-out item with a money-in item for the same amount, from two
  // different apps, close in time: most likely a transfer between the user's own
  // accounts (e.g. Maybank to TNG eWallet). Each item is used in one pair at most.
  // items: [{id, at (ms), amount, type, sourceKey}]. Returns [{outId, inId}].
  function findTransferPairs(items,windowMs=15*60*1000){
    const list=(items||[]).filter(x=>x&&x.id&&Number(x.amount)>0&&Number.isFinite(x.at));
    const outs=list.filter(x=>x.type==='expense'),ins=list.filter(x=>x.type==='income');
    const options=[];
    for(const o of outs)for(const i of ins){
      if(Math.round(o.amount*100)!==Math.round(i.amount*100))continue;
      if(!o.sourceKey||!i.sourceKey||o.sourceKey===i.sourceKey)continue;
      const gap=Math.abs(o.at-i.at);if(gap>windowMs)continue;
      options.push({o,i,gap});
    }
    options.sort((a,b)=>a.gap-b.gap);
    const used=new Set(),pairs=[];
    for(const {o,i} of options){if(used.has(o.id)||used.has(i.id))continue;used.add(o.id);used.add(i.id);pairs.push({outId:o.id,inId:i.id});}
    return pairs;
  }
  // Phones sometimes send the same notification twice (the app re-posts or updates
  // it). items: [{id, at (ms), message, amount, type, sourceKey, party}], any order.
  // Returns {exact:[ids to drop], similar:{id: id of the earlier item it repeats}}.
  //  - exact: the same text (ignoring case and spacing) within windowMs of an earlier item.
  //  - similar: different text but the same amount, direction, app and payee within
  //    similarMs. Could be two real payments, so it is only flagged for the user.
  function findDuplicates(items,windowMs=10*60*1000,similarMs=3*60*1000){
    const norm=t=>String(t||'').toLowerCase().replace(/\s+/g,' ').trim();
    const list=(items||[]).filter(x=>x&&x.id&&Number.isFinite(x.at)).slice().sort((a,b)=>a.at-b.at||String(a.id).localeCompare(String(b.id)));
    const exact=[],similar={},kept=[];
    for(const x of list){
      const text=norm(x.message);
      if(kept.some(k=>norm(k.message)===text&&x.at-k.at<=windowMs)){exact.push(x.id);continue;}
      const twin=Number(x.amount)>0?kept.find(k=>x.at-k.at<=similarMs&&Math.round(k.amount*100)===Math.round(x.amount*100)&&k.type===x.type&&k.sourceKey===x.sourceKey&&partyKey(k.party)===partyKey(x.party)):null;
      if(twin)similar[x.id]=twin.id;
      kept.push(x);
    }
    return {exact,similar};
  }
  function looksLikeTransfer(text){return TRANSFER_HINT.test(String(text||''));}
  const api={parseCapture,partyKey,sourceLabel,findTransferPairs,findDuplicates,looksLikeTransfer};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.WealthFlowCapture=api;
})(typeof self!=='undefined'?self:this);

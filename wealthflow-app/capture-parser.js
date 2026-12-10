/* WealthFlow phone auto-log: turns a bank or e-wallet notification into a suggested
   transaction. It only suggests; the user confirms every item in the app.
   Wording differs between banks and changes over time, so every rule here is a
   best guess. Unknown wording still shows up in the inbox for manual review. */
(function(root){
  'use strict';
  const AMOUNT=/(?:RM|MYR)\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/gi;
  const BALANCE_BEFORE=/(?:bal(?:ance)?|baki|available|limit|had)\W{0,3}(?:\w+\W{1,3}){0,2}$/i;
  // Words that mean money came IN, or went OUT. The earliest match in the text wins.
  const INCOME=/\b(received|receive|credited|deposit(?:ed)?|refund(?:ed)?|cashback|cash back|incoming|sent you|transferred to you|top[- ]?up received|salary|gaji|terima|diterima|masuk|dikreditkan|kredit)\b/i;
  const EXPENSE=/\b(paid|pay|payment|spent|spend|debited|deducted|purchase[ds]?|charged|withdrawn|withdrawal|sent|transfer(?:red)? to|duitnow to|card transaction|transaction at|txn at|bayar|bayaran|dibayar|pembelian|ditolak|pengeluaran)\b/i;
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
    ['Bills & Utilities',/\btnb\b|tenaga|unifi|tm ?net|maxis|celcom|digi|u ?mobile|yes 4g|air selangor|syabas|indah water|astro|time dotcom|ranhill|sesb|cukai|lhdn|jompay/i],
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
    if(i<0&&e<0)return {type:'expense',sure:false};
    if(i<0)return {type:'expense',sure:true};
    if(e<0)return {type:'income',sure:true};
    return {type:i<e?'income':'expense',sure:true};
  }
  function findParty(text,amount,type){
    const after=amount?text.slice(amount.end):text;
    const before=amount?text.slice(0,amount.index):'';
    const words=type==='income'?'from|daripada|by|oleh':'at|to|@|kepada|di|for merchant|merchant';
    const re=new RegExp('(?:^|\\s)(?:'+words+')\\s*:?\\s+["\']?([A-Za-z0-9][A-Za-z0-9&\'.()\\-* /]{1,48}?)["\']?(?=\\s+(?:on|for|via|using|with|ref|reference|at|from|to|dated|dgn|pada|untuk|was|is|has|have|approved|successful|succeeded|completed|declined|berjaya|telah)\\b|\\s*[.,;!:|]|\\s+\\d{1,2}[/-]|$)','i');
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
      note:(party?(dir.type==='income'?'From ':'')+party:(source||'Phone notification')).slice(0,140)
    };
  }
  // A short, stable key for remembering the category a user picks for a merchant.
  function partyKey(party){return String(party||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().slice(0,40);}
  const api={parseCapture,partyKey,sourceLabel};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.WealthFlowCapture=api;
})(typeof self!=='undefined'?self:this);

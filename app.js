(() => {
  'use strict';
  const STORAGE_KEY = 'dompetku.data.v1';
  const DEFAULT_CATEGORIES = {
    expense: ['Makanan & minuman','Transportasi','Belanja','Tagihan','Hiburan','Kesehatan','Pendidikan','Lainnya'],
    income: ['Gaji','Uang saku','Bonus','Hasil usaha','Investasi','Hadiah','Lainnya']
  };
  const $ = (id) => document.getElementById(id);
  const state = {
    data: null,
    selectedAccount: 'all',
    chartRange: 7,
    compareMode: 'yesterday',
    transactionType: 'expense',
    editingTransactionId: null,
    toastTimer: null
  };

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function parseISO(s) {
    const [y,m,d] = String(s).split('-').map(Number);
    return new Date(y, (m || 1)-1, d || 1, 12, 0, 0);
  }
  function addDays(date, n) { const d = new Date(date); d.setDate(d.getDate()+n); return d; }
  function isoDate(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
  function monthKey(s) { return String(s).slice(0,7); }
  function formatMoney(value, compact=false) {
    const n = Math.round(Number(value) || 0);
    if (compact && Math.abs(n) >= 1000000) return `Rp${(n/1000000).toLocaleString('id-ID',{maximumFractionDigits:1})}jt`;
    if (compact && Math.abs(n) >= 1000) return `Rp${(n/1000).toLocaleString('id-ID',{maximumFractionDigits:0})}rb`;
    return 'Rp' + new Intl.NumberFormat('id-ID',{maximumFractionDigits:0}).format(n);
  }
  function formatDate(s, opts={day:'2-digit',month:'short',year:'numeric'}) {
    return new Intl.DateTimeFormat('id-ID', opts).format(parseISO(s));
  }
  function safeId() { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2,8)}`; }
  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function parseAmount(raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
    let s = String(raw ?? '').trim().toLowerCase();
    if (!s) return null;
    s = s.replace(/rp\.?/g,'').replace(/\s+/g,'').replace(/[\u00a0]/g,'');
    let multiplier = 1;
    const suffix = s.match(/(miliar|m|juta|jt|ribu|rb|k)$/i);
    if (suffix) {
      const unit = suffix[1].toLowerCase();
      multiplier = (unit === 'k' || unit === 'rb' || unit === 'ribu') ? 1000 : (unit === 'm' || unit === 'jt' || unit === 'juta') ? 1000000 : 1000000000;
      s = s.slice(0, -suffix[1].length);
    }
    if (!s || !/^\d[\d.,]*$/.test(s)) return null;
    // 25.000 / 25,000 / 1.500.000 are treated as Indonesian thousands grouping.
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g,'');
    else if (s.includes('.') && s.includes(',')) {
      // With both marks, the rightmost mark is treated as decimal; the other is grouping.
      const decimalMark = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
      const groupingMark = decimalMark === '.' ? ',' : '.';
      s = s.split(groupingMark).join('').replace(decimalMark,'.');
    } else if ((s.match(/[.,]/g) || []).length > 1) {
      const sep = s.includes('.') ? '.' : ',';
      const parts = s.split(sep);
      if (parts.slice(1).every(p => p.length === 3)) s = parts.join('');
      else return null;
    } else if (/[.,]/.test(s)) {
      const parts = s.split(/[.,]/);
      if (parts[1]?.length === 3) s = parts.join('');
      else s = `${parts[0]}.${parts[1] || '0'}`;
    }
    const n = Number(s) * multiplier;
    if (!Number.isFinite(n) || n <= 0 || n > 999999999999) return null;
    return Math.round(n);
  }
  function defaultData() {
    return {
      version: 1,
      accounts: [
        {id:'daily', name:'Kebutuhan Harian', openingBalance:0},
        {id:'cold', name:'Uang Dingin', openingBalance:0}
      ],
      transactions: []
    };
  }
  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) return defaultData();
      parsed.accounts = parsed.accounts.filter(a => a && a.id && typeof a.name === 'string').map(a => ({id:String(a.id),name:a.name,openingBalance:Math.max(0,Number(a.openingBalance)||0)}));
      parsed.transactions = parsed.transactions.filter(t => t && t.id && t.accountId && ['income','expense'].includes(t.type) && Number.isFinite(Number(t.amount)) && Number(t.amount)>0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date));
      if (!parsed.accounts.length) parsed.accounts = defaultData().accounts;
      return parsed;
    } catch { return defaultData(); }
  }
  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); return true; }
    catch { showToast('Penyimpanan penuh atau tidak tersedia. Ekspor cadangan data Anda.'); return false; }
  }
  function getAccount(id) { return state.data.accounts.find(a => a.id === id); }
  function visibleTransactions() {
    return state.data.transactions.filter(t => state.selectedAccount === 'all' || t.accountId === state.selectedAccount);
  }
  function balanceFor(accountId) {
    const account = getAccount(accountId);
    if (!account) return 0;
    return account.openingBalance + state.data.transactions.filter(t => t.accountId === accountId).reduce((sum,t) => sum + (t.type === 'income' ? 1 : -1)*Number(t.amount),0);
  }
  function sumsFor(transactions) {
    return transactions.reduce((a,t) => { a[t.type] += Number(t.amount); return a; }, {income:0,expense:0});
  }
  function txForDate(date) { return visibleTransactions().filter(t => t.date === date); }
  function currentMonthTransactions() { const m = monthKey(todayISO()); return visibleTransactions().filter(t => monthKey(t.date) === m); }
  function accountName(id) { return getAccount(id)?.name || 'Sumber dihapus'; }

  function renderSourceChips() {
    const items = [{id:'all',name:'Semua sumber'}, ...state.data.accounts];
    $('sourceChips').innerHTML = items.map(a => `<button class="source-chip ${state.selectedAccount===a.id?'active':''}" data-source="${escapeHTML(a.id)}">${escapeHTML(a.name)}</button>`).join('');
    $('sourceChips').querySelectorAll('[data-source]').forEach(b => b.addEventListener('click', () => {
      state.selectedAccount = b.dataset.source; renderAll();
    }));
  }
  function renderSummary() {
    const accounts = state.data.accounts;
    const totalBalance = accounts.reduce((s,a) => s + balanceFor(a.id),0);
    const selectedBalance = state.selectedAccount === 'all' ? totalBalance : balanceFor(state.selectedAccount);
    $('totalBalance').textContent = formatMoney(selectedBalance);
    $('balanceBreakdown').innerHTML = (state.selectedAccount === 'all' ? accounts : accounts.filter(a=>a.id===state.selectedAccount)).map((a,i)=>
      `<span class="balance-item"><i class="balance-item-dot ${i%2?'blue':''}"></i>${escapeHTML(a.name)} <b>${formatMoney(balanceFor(a.id))}</b></span>`).join('') || '<span class="balance-item">Belum ada sumber uang</span>';
    const month = sumsFor(currentMonthTransactions());
    $('monthIncome').textContent = formatMoney(month.income, true);
    $('monthExpense').textContent = formatMoney(month.expense, true);
    $('todayDate').textContent = formatDate(todayISO(),{day:'numeric',month:'short',year:'numeric'});
    $('todayLabel').textContent = `RINGKASAN · ${formatDate(todayISO(),{weekday:'long'}).toUpperCase()}`;
  }
  function comparisonData() {
    const today = todayISO();
    const todayExpense = sumsFor(txForDate(today)).expense;
    let baseline = 0, label = '';
    if (state.compareMode === 'yesterday') {
      const yesterday = isoDate(addDays(parseISO(today),-1));
      baseline = sumsFor(txForDate(yesterday)).expense;
      label = `Kemarin · ${formatDate(yesterday,{day:'numeric',month:'short'})}`;
    } else {
      const dates = Array.from({length:7},(_,i)=>isoDate(addDays(parseISO(today),-(i+1))));
      baseline = dates.reduce((sum,d)=>sum+sumsFor(txForDate(d)).expense,0)/7;
      label = 'Rata-rata 7 hari sebelumnya';
    }
    const delta = todayExpense - baseline;
    const ratio = baseline > 0 ? Math.abs(delta)/baseline*100 : (todayExpense > 0 ? 100 : 0);
    return {todayExpense,baseline,delta,ratio,label};
  }
  function renderComparison() {
    const c = comparisonData();
    const lower = c.delta < 0, higher = c.delta > 0;
    let status = 'Belum ada perubahan', className='neutral', symbol='—';
    if (lower) { status = 'Lebih hemat'; className='good'; symbol='↓'; }
    else if (higher) { status = 'Lebih boros'; className='bad'; symbol='↑'; }
    const desc = c.baseline === 0
      ? (c.todayExpense === 0 ? 'Belum ada pengeluaran hari ini maupun pada periode pembanding.' : 'Tidak ada pengeluaran pada periode pembanding; pengeluaran hari ini mulai tercatat.')
      : `${formatMoney(Math.abs(c.delta))} ${lower?'lebih sedikit':higher?'lebih banyak':'sama dengan'} dibanding ${c.label.toLowerCase()}.`;
    const percent = c.baseline > 0 ? `${c.ratio.toFixed(0)}%` : (c.todayExpense > 0 ? '—' : '0%');
    const width = c.baseline > 0 ? Math.min(100,c.ratio) : (c.todayExpense>0?100:0);
    $('comparisonContent').innerHTML = `
      <div class="compare-main"><div><div class="compare-caption">Pengeluaran hari ini</div><div class="compare-amount">${formatMoney(c.todayExpense)}</div></div><div class="compare-status ${className}">${symbol} ${status}</div></div>
      <div class="compare-detail">Pembanding: <b>${formatMoney(c.baseline)}</b> · ${escapeHTML(c.label)}<br>${escapeHTML(desc)}</div>
      <div class="compare-progress"><span class="${higher?'bad-bar':''}" style="width:${width}%"></span></div>
      <div class="compare-detail">Selisih: <b>${c.delta===0?formatMoney(0):`${higher?'+':'−'}${formatMoney(Math.abs(c.delta))}`}</b> · Perubahan ${percent}</div>`;
  }
  function bucketData(range) {
    const now = parseISO(todayISO());
    let buckets=[];
    if (range === 365) {
      for (let i=11;i>=0;i--) { const d=new Date(now.getFullYear(),now.getMonth()-i,1,12); buckets.push({key:isoDate(d).slice(0,7),label:new Intl.DateTimeFormat('id-ID',{month:'short'}).format(d)}); }
      const map = new Map(buckets.map(b=>[b.key,{...b,income:0,expense:0}]));
      visibleTransactions().forEach(t=>{const k=monthKey(t.date);if(map.has(k))map.get(k)[t.type]+=Number(t.amount);});
      return [...map.values()];
    }
    for(let i=range-1;i>=0;i--){const d=addDays(now,-i);buckets.push({key:isoDate(d),label:range===7?new Intl.DateTimeFormat('id-ID',{weekday:'short'}).format(d):String(d.getDate())});}
    const map=new Map(buckets.map(b=>[b.key,{...b,income:0,expense:0}]));
    visibleTransactions().forEach(t=>{if(map.has(t.date))map.get(t.date)[t.type]+=Number(t.amount);});
    return [...map.values()];
  }
  function renderChart() {
    const range=state.chartRange, data=bucketData(range);
    $('chartPeriodLabel').textContent = range===365?'12 bulan terakhir':`${range} hari terakhir`;
    const max=Math.max(1,...data.flatMap(d=>[d.income,d.expense]));
    const w=500,h=174,left=38,right=8,top=10,bottom=27,plotW=w-left-right,plotH=h-top-bottom;
    const step=plotW/data.length, barW=Math.max(2,Math.min(11,step*.27));
    const yFor=v=>top+plotH-(v/max)*plotH;
    let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Grafik arus kas ${range===365?'12 bulan':range+' hari'}">`;
    for(let i=0;i<4;i++){const y=top+(plotH/3)*i,val=max*(1-i/3);svg+=`<line x1="${left}" y1="${y}" x2="${w-right}" y2="${y}" stroke="#edf0f5" stroke-width="1"/><text x="${left-7}" y="${y+3}" font-size="8" text-anchor="end" fill="#a4adba">${val===0?'0':shortValue(val)}</text>`;}
    data.forEach((d,i)=>{
      const cx=left+step*i+step/2, ih=(d.income/max)*plotH, eh=(d.expense/max)*plotH;
      const ix=cx-barW-1, ex=cx+1;
      svg+=`<rect x="${ix}" y="${top+plotH-ih}" width="${barW}" height="${Math.max(ih, d.income?1:0)}" rx="${Math.min(3,barW/2)}" fill="#52b58e"><title>${escapeHTML(d.label)} · Pemasukan ${formatMoney(d.income)}</title></rect>`;
      svg+=`<rect x="${ex}" y="${top+plotH-eh}" width="${barW}" height="${Math.max(eh, d.expense?1:0)}" rx="${Math.min(3,barW/2)}" fill="#e17b75"><title>${escapeHTML(d.label)} · Pengeluaran ${formatMoney(d.expense)}</title></rect>`;
      const showLabel=range<=30 || i%2===0 || range===365;
      if(showLabel) svg+=`<text x="${cx}" y="${h-8}" font-size="8" text-anchor="middle" fill="#9aa4b2">${escapeHTML(d.label)}</text>`;
    });
    svg+='</svg>';
    $('chartWrap').innerHTML=svg;
    const total=sumsFor(visibleTransactions().filter(t=>{
      if(range===365)return t.date>=data[0].key+'-01' && t.date<=todayISO();
      return t.date>=data[0].key && t.date<=todayISO();
    }));
    $('chartSummary').innerHTML=`<div>Total pemasukan<b>${formatMoney(data.reduce((s,d)=>s+d.income,0),true)}</b></div><div style="text-align:right">Total pengeluaran<b>${formatMoney(data.reduce((s,d)=>s+d.expense,0),true)}</b></div>`;
  }
  function shortValue(n){if(n>=1000000)return `${(n/1000000).toFixed(n>=10000000?0:1)}jt`;if(n>=1000)return `${Math.round(n/1000)}k`;return Math.round(n).toString();}
  function transactionRow(t, compact=false) {
    const account=accountName(t.accountId), sign=t.type==='income'?'+':'−';
    const title=t.note?.trim() || t.category || (t.type==='income'?'Pemasukan':'Pengeluaran');
    return `<article class="transaction-row" data-tx-row="${escapeHTML(t.id)}">
      <div class="transaction-symbol ${t.type}">${t.type==='income'?'↓':'↑'}</div>
      <div class="transaction-info"><div class="transaction-title">${escapeHTML(title)}</div><div class="transaction-subtitle">${escapeHTML(t.category||'Lainnya')} · ${escapeHTML(account)} · ${formatDate(t.date,{day:'numeric',month:'short',year:'numeric'})}</div></div>
      <div class="transaction-right"><div class="transaction-amount ${t.type}">${sign}${formatMoney(t.amount)}</div><div class="transaction-row-actions"><button class="mini-action" data-edit="${escapeHTML(t.id)}">Edit</button><button class="mini-action" data-delete="${escapeHTML(t.id)}">Hapus</button></div></div>
    </article>`;
  }
  function bindTransactionActions(root) {
    root.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>editTransaction(b.dataset.edit)));
    root.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',()=>deleteTransaction(b.dataset.delete)));
  }
  function sortedTransactions(list){return [...list].sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||0)-(a.createdAt||0));}
  function renderRecent() {
    const list=sortedTransactions(visibleTransactions()).slice(0,5);
    $('transactionList').innerHTML=list.length?list.map(t=>transactionRow(t,true)).join(''):'<div class="empty-state">Belum ada transaksi.<br>Mulai dengan mencatat pemasukan atau pengeluaran pertamamu.</div>';
    bindTransactionActions($('transactionList'));
  }
  function renderFullHistory() {
    const type=$('historyTypeFilter').value, account=$('historyAccountFilter').value;
    const list=sortedTransactions(state.data.transactions).filter(t=>(type==='all'||t.type===type)&&(account==='all'||t.accountId===account));
    $('fullTransactionList').innerHTML=list.length?list.map(t=>transactionRow(t)).join(''):'<div class="empty-state">Tidak ada transaksi yang cocok dengan filter.</div>';
    bindTransactionActions($('fullTransactionList'));
  }
  function updateAccountSelects() {
    const opts=state.data.accounts.map(a=>`<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}</option>`).join('');
    $('accountInput').innerHTML=opts;
    $('historyAccountFilter').innerHTML='<option value="all">Semua sumber</option>'+opts;
    if(state.selectedAccount!=='all'&&!getAccount(state.selectedAccount))state.selectedAccount='all';
  }
  function renderAccountManager() {
    $('accountManagerList').innerHTML=state.data.accounts.map(a=>`<div class="account-manager-row"><div class="account-avatar">${escapeHTML(a.name.trim().charAt(0).toUpperCase()||'S')}</div><div class="account-manager-name">${escapeHTML(a.name)}</div><div class="account-manager-balance">${formatMoney(balanceFor(a.id))}</div><button class="account-action" data-account-edit="${escapeHTML(a.id)}">Ubah</button></div>`).join('');
    $('accountManagerList').querySelectorAll('[data-account-edit]').forEach(b=>b.addEventListener('click',()=>{
      const a=getAccount(b.dataset.accountEdit); if(!a)return;
      $('editAccountId').value=a.id; $('accountNameInput').value=a.name; $('openingBalanceInput').value=String(a.openingBalance);
      $('saveAccountButton').textContent='Simpan perubahan'; $('cancelAccountEdit').hidden=false; $('accountNameInput').focus();
    }));
  }
  function renderAll() {
    renderSourceChips(); updateAccountSelects(); renderSummary(); renderComparison(); renderChart(); renderRecent(); renderAccountManager();
  }
  function showToast(message) {
    const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),2600);
  }
  function openModal(id) { $(id).classList.add('open'); $(id).setAttribute('aria-hidden','false'); document.body.style.overflow='hidden'; }
  function closeModal(id) { $(id).classList.remove('open'); $(id).setAttribute('aria-hidden','true'); if(!document.querySelector('.modal-backdrop.open'))document.body.style.overflow=''; }
  function setTransactionType(type) {
    state.transactionType=type;
    document.querySelectorAll('.type-option').forEach(b=>b.classList.toggle('active',b.dataset.type===type));
    const category=$('categoryInput');category.innerHTML=DEFAULT_CATEGORIES[type].map(c=>`<option>${escapeHTML(c)}</option>`).join('');
    $('transactionModalTitle').textContent=state.editingTransactionId?'Ubah transaksi':'Catat transaksi';
    updateAmountHint();
  }
  function resetTransactionForm() {
    state.editingTransactionId=null;$('transactionForm').reset();$('dateInput').value=todayISO();
    $('transactionModalTitle').textContent='Catat transaksi';$('saveTransactionButton').textContent='Simpan transaksi';
    setTransactionType('expense'); if(state.selectedAccount!=='all'&&getAccount(state.selectedAccount))$('accountInput').value=state.selectedAccount;
    $('amountHint').textContent='Bisa ketik 25000, 25k, atau 25.000.';$('amountHint').className='amount-hint';
  }
  function updateAmountHint() {
    const parsed=parseAmount($('amountInput').value);const hint=$('amountHint');
    if(!$('amountInput').value.trim()){hint.textContent='Bisa ketik 25000, 25k, atau 25.000.';hint.className='amount-hint';}
    else if(parsed){hint.textContent=`Akan dicatat sebagai ${formatMoney(parsed)}.`;hint.className='amount-hint valid';}
    else{hint.textContent='Format nominal belum dikenali. Contoh: 25000, 25k, 25.000.';hint.className='amount-hint invalid';}
  }
  function openNewTransaction() { resetTransactionForm();openModal('transactionModal');setTimeout(()=>$('amountInput').focus(),100); }
  function editTransaction(id) {
    const t=state.data.transactions.find(x=>x.id===id);if(!t)return;
    state.editingTransactionId=id;setTransactionType(t.type);$('amountInput').value=String(t.amount);$('accountInput').value=t.accountId;$('dateInput').value=t.date;$('categoryInput').value=t.category;$('noteInput').value=t.note||'';
    $('transactionModalTitle').textContent='Ubah transaksi';$('saveTransactionButton').textContent='Simpan perubahan';updateAmountHint();closeModal('allTransactionsModal');openModal('transactionModal');
  }
  function deleteTransaction(id) {
    const t=state.data.transactions.find(x=>x.id===id);if(!t)return;
    if(!confirm(`Hapus transaksi ${formatMoney(t.amount)}?`))return;
    state.data.transactions=state.data.transactions.filter(x=>x.id!==id);persist();renderAll();renderFullHistory();showToast('Transaksi berhasil dihapus.');
  }
  function onSaveTransaction(e) {
    e.preventDefault();const amount=parseAmount($('amountInput').value);
    if(!amount){showToast('Masukkan nominal yang valid.');$('amountInput').focus();return;}
    const accountId=$('accountInput').value;if(!getAccount(accountId)){showToast('Pilih sumber uang yang tersedia.');return;}
    const tx={id:state.editingTransactionId||safeId(),type:state.transactionType,amount,accountId,date:$('dateInput').value,category:$('categoryInput').value||'Lainnya',note:$('noteInput').value.trim(),createdAt:Date.now()};
    if(!tx.date){showToast('Pilih tanggal transaksi.');return;}
    if(state.editingTransactionId){const idx=state.data.transactions.findIndex(x=>x.id===state.editingTransactionId);if(idx>=0)state.data.transactions[idx]={...state.data.transactions[idx],...tx};}
    else state.data.transactions.push(tx);
    persist();closeModal('transactionModal');renderAll();renderFullHistory();showToast(state.editingTransactionId?'Perubahan transaksi tersimpan.':'Transaksi berhasil disimpan.');
  }
  function onSaveAccount(e) {
    e.preventDefault();const id=$('editAccountId').value,name=$('accountNameInput').value.trim(),opening=parseAmount($('openingBalanceInput').value)||0;
    if(!name){showToast('Nama sumber uang wajib diisi.');return;}
    if(id){const a=getAccount(id);if(a){a.name=name;a.openingBalance=opening;}showToast('Sumber uang diperbarui.');}
    else{state.data.accounts.push({id:safeId(),name,openingBalance:opening});showToast('Sumber uang ditambahkan.');}
    $('accountForm').reset();$('editAccountId').value='';$('saveAccountButton').textContent='Tambah sumber';$('cancelAccountEdit').hidden=true;
    persist();renderAll();renderFullHistory();
  }
  function exportBackup() {
    const backup={...state.data,exportedAt:new Date().toISOString(),app:'Dompetku'};
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});downloadBlob(blob,`dompetku-backup-${todayISO()}.json`);showToast('Cadangan JSON berhasil dibuat.');
  }
  function downloadBlob(blob,name) { const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000); }
  async function importBackup(file) {
    if(!file)return;
    try{const parsed=JSON.parse(await file.text());if(!parsed||!Array.isArray(parsed.accounts)||!Array.isArray(parsed.transactions))throw new Error('Format file tidak sesuai.');
      if(!confirm(`Pulihkan ${parsed.transactions.length} transaksi dari cadangan? Data saat ini akan diganti.`))return;
      state.data={version:1,accounts:parsed.accounts.map(a=>({id:String(a.id||safeId()),name:String(a.name||'Sumber uang'),openingBalance:Math.max(0,Number(a.openingBalance)||0)})),transactions:parsed.transactions.filter(t=>t&&['income','expense'].includes(t.type)&&Number(t.amount)>0&&/^\d{4}-\d{2}-\d{2}$/.test(t.date)).map(t=>({...t,id:String(t.id||safeId()),amount:Math.round(Number(t.amount)),accountId:String(t.accountId)}))};
      if(!state.data.accounts.length)throw new Error('Cadangan tidak memiliki sumber uang.');
      // Keep transactions whose original account has been removed under a restored fallback account.
      const ids=new Set(state.data.accounts.map(a=>a.id));state.data.transactions.forEach(t=>{if(!ids.has(t.accountId))t.accountId=state.data.accounts[0].id;});
      persist();state.selectedAccount='all';renderAll();renderFullHistory();showToast('Cadangan berhasil dipulihkan.');
    }catch(err){showToast(err.message||'Gagal membaca file cadangan.');}
    finally{$('importBackupInput').value='';}
  }
  function setupEvents() {
    $('addTransactionButton').addEventListener('click',openNewTransaction);
    $('transactionForm').addEventListener('submit',onSaveTransaction);
    $('amountInput').addEventListener('input',updateAmountHint);
    $('settingsButton').addEventListener('click',()=>{renderAccountManager();openModal('settingsModal');});
    $('accountForm').addEventListener('submit',onSaveAccount);
    $('cancelAccountEdit').addEventListener('click',()=>{$('accountForm').reset();$('editAccountId').value='';$('saveAccountButton').textContent='Tambah sumber';$('cancelAccountEdit').hidden=true;});
    $('exportBackupButton').addEventListener('click',exportBackup);
    $('importBackupInput').addEventListener('change',e=>importBackup(e.target.files?.[0]));
    $('clearDataButton').addEventListener('click',()=>{
      if(!confirm('Hapus semua transaksi? Saldo awal setiap sumber uang akan tetap tersimpan. Tindakan ini tidak dapat dibatalkan.'))return;
      state.data.transactions=[];persist();renderAll();renderFullHistory();showToast('Semua transaksi telah dihapus.');
    });
    document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>closeModal(b.dataset.close)));
    document.querySelectorAll('.modal-backdrop').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)closeModal(m.id);}));
    document.querySelectorAll('.type-option').forEach(b=>b.addEventListener('click',()=>setTransactionType(b.dataset.type)));
    document.querySelectorAll('.comparison-tab').forEach(b=>b.addEventListener('click',()=>{state.compareMode=b.dataset.compare;document.querySelectorAll('.comparison-tab').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-selected',x===b?'true':'false');});renderComparison();}));
    document.querySelectorAll('.range-tab').forEach(b=>b.addEventListener('click',()=>{state.chartRange=Number(b.dataset.range);document.querySelectorAll('.range-tab').forEach(x=>x.classList.toggle('active',x===b));renderChart();}));
    $('allTransactionsButton').addEventListener('click',()=>{renderFullHistory();openModal('allTransactionsModal');});
    $('historyTypeFilter').addEventListener('change',renderFullHistory);$('historyAccountFilter').addEventListener('change',renderFullHistory);
    $('historyNav').addEventListener('click',()=>{renderFullHistory();openModal('allTransactionsModal');});
    $('homeNav').addEventListener('click',()=>window.scrollTo({top:0,behavior:'smooth'}));
    $('backupNav').addEventListener('click',()=>{renderAccountManager();openModal('settingsModal');});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.modal-backdrop.open').forEach(m=>closeModal(m.id));});
  }
  function boot() {
    state.data=loadData();$('dateInput').value=todayISO();updateAccountSelects();setupEvents();setTransactionType('expense');renderAll();
    if('serviceWorker' in navigator && location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
  boot();
})();

#!/usr/bin/env python3
"""Generate a local, read-only overview of all Rental companies."""
import argparse
import base64
import json
import subprocess
import webbrowser
from pathlib import Path

QUERY = """
select coalesce(json_agg(row_to_json(x) order by x.name), '[]'::json)
from (
    select c.id, c.name, encode(c.brand_logo, 'base64') as logo,
           s.plan_code, p.name as plan_name, s.monthly_amount, s.status, s.paid_through,
           coalesce(v.total, 0) as vehicle_count,
           coalesce(r.total, 0) as reservation_count,
           coalesce(m.total, 0) as received_this_month,
           coalesce((select json_agg(row_to_json(h) order by h.paid_on desc, h.created_at desc)
               from (select amount, paid_on, covers_through, method, note, created_at
                     from subscription_payments where company_id=c.id) h), '[]'::json) as payment_history,
           coalesce((select json_agg(row_to_json(q) order by q.created_at desc) from (
               select id, category, title, description, status, quote_amount, quote_notes, created_at
               from company_change_requests where company_id=c.id
           ) q), '[]'::json) as change_requests
    from companies c
    left join company_subscriptions s on s.company_id = c.id
    left join platform_plans p on p.code = s.plan_code
    left join lateral (
        select count(*) as total from vehicles
        where company_id = c.id and operational_status = 'ACTIVE'
    ) v on true
    left join lateral (
        select count(*) as total from reservations where company_id = c.id
    ) r on true
    left join lateral (
        select sum(amount) as total from subscription_payments
        where company_id = c.id and paid_on >= date_trunc('month', current_date)
          and paid_on < date_trunc('month', current_date) + interval '1 month'
    ) m on true
) x;
"""

PAGE = """<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rental · Panel global</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f6f5;color:#17332f;font:15px system-ui,sans-serif}
header{background:#123d37;color:white;padding:28px max(20px,calc((100vw - 1160px)/2))}
header small{letter-spacing:.16em;color:#b0d9cc}h1{margin:8px 0;font-size:32px}p{margin:6px 0}
main{max-width:1200px;margin:auto;padding:24px 20px 50px}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}
.card,section{background:white;border:1px solid #dce7e2;border-radius:14px;padding:18px}
.card small,.muted{color:#5c716a}.value{font-size:27px;font-weight:700;margin-top:8px}
section{margin-top:20px}h2{margin:0 0 12px}.filters{display:flex;gap:10px;flex-wrap:wrap;margin:15px 0}
input,select{font:inherit;border:1px solid #ccd9d3;border-radius:8px;padding:10px;background:white;color:inherit}
input{flex:1;min-width:160px}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap}
th,td{text-align:left;padding:12px 9px;border-bottom:1px solid #e3ebe7}th{font-size:12px;color:#5c716a}
.identity{display:flex;align-items:center;gap:10px}.logo{width:38px;height:38px;border-radius:9px;background:#dcece5;display:grid;place-items:center;overflow:hidden;font-weight:700}
.logo img{width:100%;height:100%;object-fit:contain}.pill{padding:5px 9px;background:#e7efeb;border-radius:20px;font-size:12px}
.good{background:#d9f3e3;color:#17613b}.late{background:#ffe8d3;color:#85400d}
button{font:inherit;cursor:pointer;border:1px solid #ccd9d3;border-radius:8px;padding:8px 12px;background:#e7efeb;color:#17332f}
dialog{border:1px solid #ccd9d3;border-radius:16px;width:min(620px,94vw);max-height:85vh;color:#17332f}
dialog::backdrop{background:#17332f80}.dialog-head{display:flex;justify-content:space-between;align-items:center;gap:10px}
.detail-row{padding:10px 0;border-bottom:1px solid #e3ebe7;overflow-wrap:anywhere}.detail-row p{white-space:pre-wrap}
</style></head><body>
<header><small>RENTAL · ADMINISTRACIÓN</small><h1>Panel global</h1><p id="stamp"></p></header>
<main><div class="stats" id="stats"></div>
<section><h2>Rentadoras</h2><p class="muted">Consulta de todas las empresas registradas. Los importes de suscripción están en DOP.</p>
<div class="filters"><input id="search" placeholder="Buscar rentadora o plan"><select id="status">
<option value="">Todos los estados</option><option value="ACTIVE">Activa</option><option value="OVERDUE">Vencida</option>
<option value="TRIAL">Prueba</option><option value="PAUSED">Pausada</option><option value="CANCELLED">Cancelada</option><option value="NONE">Sin configurar</option>
</select></div><div class="scroll"><table><thead><tr><th>Rentadora</th><th>Vehículos</th><th>Reservas</th><th>Plan</th><th>Mensualidad</th><th>Estado</th><th>Vigente hasta</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>
<p class="muted" id="count"></p></section><section><h2>Tickets</h2>
<div class="filters"><input id="ticketSearch" placeholder="Buscar ticket o rentadora"><select id="ticketStatus">
<option value="">Todos los estados</option><option value="REQUESTED">Recibido</option><option value="IN_REVIEW">En revisión</option>
<option value="QUOTED">Cotizado</option><option value="APPROVED">Aprobado</option><option value="COMPLETED">Completado</option><option value="DECLINED">Rechazado</option>
</select></div><div id="changes"></div></section></main>
<dialog id="detail"><div class="dialog-head"><h2 id="detailTitle"></h2><button id="closeDetail">Cerrar</button></div><div id="detailBody"></div></dialog>
<script>
const data = __DATA__;
const generated = __STAMP__;
const el = id => document.getElementById(id);
const money = n => new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP'}).format(Number(n || 0));
const today = new Date(); today.setHours(0,0,0,0);
const day = d => d ? new Date(d+'T00:00:00') : null;
const status = r => !r.status ? 'NONE' : ['ACTIVE','TRIAL'].includes(r.status) && day(r.paid_through) < today ? 'OVERDUE' : r.status;
const labels = {ACTIVE:'Activa',OVERDUE:'Vencida',TRIAL:'Prueba',PAUSED:'Pausada',CANCELLED:'Cancelada',NONE:'Sin configurar'};
const make = (tag, text, cls) => {const e=document.createElement(tag); if(text !== undefined) e.textContent=text; if(cls) e.className=cls; return e;};
el('stamp').textContent='Consulta local generada el '+generated;
const metrics = [
 ['Rentadoras',data.length],
 ['Vehículos activos',data.reduce((s,r)=>s+Number(r.vehicle_count),0)],
 ['Suscripciones activas',data.filter(r=>status(r)==='ACTIVE').length],
 ['Vencidas',data.filter(r=>status(r)==='OVERDUE').length],
 ['Tickets pendientes',data.reduce((s,r)=>s+(r.change_requests || []).filter(t=>['REQUESTED','IN_REVIEW','QUOTED'].includes(t.status)).length,0)],
 ['Cobrado este mes',money(data.reduce((s,r)=>s+Number(r.received_this_month),0))]
];
metrics.forEach(([label,value])=>{const card=make('div',undefined,'card');card.append(make('small',label),make('div',value,'value'));el('stats').append(card);});
function render(){
 const q=el('search').value.toLocaleLowerCase().trim(), filter=el('status').value;
 const rows=data.filter(r=>(r.name+' '+(r.plan_name||'')).toLocaleLowerCase().includes(q)&&(!filter||status(r)===filter));
 el('rows').replaceChildren();
 rows.forEach(r=>{
  const tr=make('tr'), identity=make('div',undefined,'identity'), logo=make('span',r.name?.charAt(0)||'R','logo');
  if(r.logo){const img=make('img');img.alt='';img.src='data:image/png;base64,'+r.logo.replace(/\\s/g,'');logo.replaceChildren(img);}
  identity.append(logo,make('strong',r.name)); const first=make('td');first.append(identity);tr.append(first);
  [r.vehicle_count,r.reservation_count,r.plan_name||'—',r.monthly_amount==null?'—':money(r.monthly_amount)].forEach(v=>tr.append(make('td',v)));
  const st=status(r), cell=make('td');cell.append(make('span',labels[st], 'pill '+(st==='ACTIVE'?'good':st==='OVERDUE'?'late':'')));tr.append(cell);
  tr.append(make('td',r.paid_through||'—'));
  const action=make('td'), button=make('button','Ver ficha');button.addEventListener('click',()=>detail(r));action.append(button);tr.append(action);el('rows').append(tr);
 });
 el('count').textContent=rows.length+' de '+data.length+' rentadoras';
}
const ticketLabels={REQUESTED:'Recibido',IN_REVIEW:'En revisión',QUOTED:'Cotizado',APPROVED:'Aprobado',COMPLETED:'Completado',DECLINED:'Rechazado'};
const categories={BUG:'Error',SUGGESTION:'Mejora',FEATURE:'Nueva función'};
function detail(company) {
 el('detailTitle').textContent=company.name;
 const body=el('detailBody');body.replaceChildren();
 body.append(make('p',company.vehicle_count+' vehículos activos · '+company.reservation_count+' reservas'));
 body.append(make('p',(company.plan_name || 'Sin plan')+' · '+(company.monthly_amount == null ? '—' : money(company.monthly_amount))+' al mes'));
 body.append(make('p',(labels[status(company)] || '')+' · vigente hasta '+(company.paid_through || '—')));
 body.append(make('h3','Historial de pagos'));
 if(!company.payment_history.length) body.append(make('p','Sin pagos registrados.'));
 company.payment_history.forEach(p=>body.append(make('div',p.paid_on+' · '+money(p.amount)+' · cubre hasta '+p.covers_through,'detail-row')));
 body.append(make('h3','Tickets'));
 if(!company.change_requests.length) body.append(make('p','Sin tickets registrados.'));
 company.change_requests.forEach(t=>body.append(make('div',t.title+' · '+(ticketLabels[t.status] || t.status),'detail-row')));
 el('detail').showModal();
}
el('closeDetail').addEventListener('click',()=>el('detail').close());
function renderTickets() {
 const query=el('ticketSearch').value.toLocaleLowerCase().trim(), filter=el('ticketStatus').value;
 el('changes').replaceChildren();
 data.forEach(company => (company.change_requests || []).forEach(request => {
 if(filter && request.status!==filter) return;
 if(!(company.name+' '+request.title+' '+request.description).toLocaleLowerCase().includes(query)) return;
 const card=make('article',undefined,'detail-row'); card.append(make('h3',request.title),make('p',company.name+' · '+(ticketLabels[request.status] || request.status)+' · '+(categories[request.category] || '')));
 card.append(make('p',request.description),make('p','ID '+request.id));
 if(request.quote_amount != null) card.append(make('p','Cotización '+money(request.quote_amount)+' · '+(request.quote_notes || '')));
 el('changes').append(card);
 }));
 if(!el('changes').children.length) el('changes').textContent='Sin tickets para mostrar.';
}
el('ticketSearch').addEventListener('input',renderTickets);el('ticketStatus').addEventListener('change',renderTickets);renderTickets();
el('search').addEventListener('input',render);el('status').addEventListener('change',render);render();
</script></body></html>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", default="rental_db")
    parser.add_argument("--output", default="target/platform-dashboard/index.html")
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    result = subprocess.run(
        ["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", args.database],
        input=QUERY, text=True, capture_output=True, check=True
    )
    data = json.loads(result.stdout)
    # The page embeds data as JavaScript. Escape HTML delimiters in the JSON.
    payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    from datetime import datetime
    stamp = json.dumps(datetime.now().astimezone().strftime("%d/%m/%Y %H:%M"))
    page = PAGE.replace("__DATA__", payload).replace("__STAMP__", stamp)
    output = Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(page, encoding="utf-8")
    print(f"Panel generado con {len(data)} rentadoras: {output}")
    if args.open:
        webbrowser.open(output.as_uri())


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.stderr.strip() or "No se pudo consultar PostgreSQL") from error

// Events travel with their collection and use the same draft and history as products.
function renderEvents() {
  const events=studio.doc.events||[];
  byId('eventEditor').innerHTML=`
    <div class="panel-header"><div><h2>Upcoming</h2>
      <p>Times are local to Kos. Guests only see announced events until they end.</p></div>
      <div class="tools"><button class="btn btn-ghost" onclick="editDiscoverCopy('events')">Edit wording</button>
      <button class="btn btn-olive" onclick="openEvent()">＋ Add event</button></div></div>
    ${events.map((event,index)=>`<div class="item-row">
      <i class="fa-solid ${MenuContent.eventIcons[event.type]||'fa-star'}"></i>
      <div class="item-main" role="button" tabindex="0" onclick="openEvent(${index})" onkeydown="if(event.key==='Enter')this.click()"><strong>${esc(getLabel(event.title))}</strong>
      <p>${esc(event.allDay?event.start.slice(0,10):event.start.replace('T',' · '))} · ${MenuContent.eventState(event)}</p></div>
      <button class="btn btn-ghost" onclick="openEvent(${index})">Edit</button>
    </div>`).join('') || '<p>No events yet. This section stays hidden on the guest menu.</p>'}`;
}
function openEvent(index) {
  const event=studio.doc.events?.[index];
  const dateField=(label,key,required=false)=>`<label>${label}
    <input class="input" type="${event?.allDay&&key==='start'?'date':'datetime-local'}" id="event-${key}" value="${esc(event?.[key]||'')}" ${required?'required':''}></label>`;
  openModal(event?'Edit event':'New event',`<form id="eventForm">
    <label>Event style<select class="select" id="eventType">
      ${Object.entries({music:'Live music',dining:'Food night',games:'Board games',tournament:'Tournament',special:'Special event'})
        .map(([v,label])=>`<option value="${v}" ${event?.type===v?'selected':''}>${label}</option>`).join('')}
    </select></label>
    <h3>Event title</h3>${buildLangInputs('event_title',event?.title||{},false,false)}
    <label class="choice"><input id="eventAllDay" type="checkbox" ${event?.allDay?'checked':''}> Date only · no hours shown</label>
    <div class="grid-2">${dateField('Starts · Athens time','start',true)}${dateField('Ends · optional','end')}</div>
    ${dateField('Announce from · optional','showFrom')}
    <p id="eventHelp">Leave announcement blank to show when published. Without an end time, the event disappears at midnight. For a late night, choose an end time on the next day.</p>
    <h3>Details</h3>${buildLangInputs('event_details',event?.description||{},true,false)}
    <label>Photo URL or filename<input class="input" id="eventImage" value="${esc(event?.image_url||'')}" oninput="updateImgPreview('eventImage','eventPreview')"></label>
    <input aria-label="Upload event photo" class="input" type="file" id="eventFile" accept="image/*" onchange="uploadMenuImage('eventFile','eventImage','eventPreview')">
    <div id="eventPreview"></div>
    <label><input type="checkbox" id="eventVisible" ${event?.is_visible===false?'':'checked'}> Show on Discover</label>
    <div class="tools"><button class="btn btn-olive">Save event to draft</button>
      ${event?'<button type="button" class="btn btn-danger" id="removeEvent">Delete event</button>':''}</div>
    </form>`);
  const allDay=byId('eventAllDay'),starts=byId('event-start'),ends=byId('event-end');
  const help=byId('eventHelp'),timedHelp=help.textContent;
  let previousTime='20:00';
  function changeTiming() {
    const date=starts.value.slice(0,10);
    if(starts.value.includes('T')) previousTime=starts.value.slice(11);
    starts.type=allDay.checked?'date':'datetime-local';
    starts.value=date&&!allDay.checked?date+'T'+previousTime:date;
    starts.parentElement.firstChild.textContent=allDay.checked?'Event date':'Starts · Athens time';
    ends.parentElement.hidden=ends.disabled=allDay.checked;
    help.textContent=allDay.checked?'Guests see the date only. The listing disappears at midnight in Kos. Leave announcement blank to show it when published.':timedHelp;
  }
  byId('eventForm').previewDraft=doc=>{
    const today=MenuContent.localMinute().slice(0,10);
    const start=starts.value||(allDay.checked?today:today+'T20:00');
    const sample={id:event?.id||'current',title:collectLangInputs('event_title'),start,
      end:allDay.checked?'':ends.value,showFrom:byId('event-showFrom').value,allDay:allDay.checked,
      description:collectLangInputs('event_details'),image_url:byId('eventImage').value.trim(),
      type:byId('eventType').value,is_visible:byId('eventVisible').checked};
    doc.events=(doc.events||[]).filter(r=>r.id!==sample.id).concat(sample).sort((a,b)=>a.start.localeCompare(b.start));
  };
  allDay.onchange=changeTiming;
  changeTiming();
  updateImgPreview('eventImage','eventPreview');
  async function save(next) {
    try {
      await editDraft(doc=>{
        doc.events=(doc.events||[]).filter(e=>e.id!==event?.id);
        if (next) doc.events.push(next);
        doc.events.sort((a,b)=>a.start.localeCompare(b.start));
      });
      closeModal();
      renderEvents();
      showToast('Events saved to draft');
    } catch (error) { alert(error.message); }
  }
  if (event) byId('removeEvent').onclick=()=>{if(confirm('Remove this event from the draft?')) return save(null);};
  byId('eventForm').onsubmit=e=>{
    e.preventDefault();
    const start=byId('event-start').value,end=allDay.checked?'':ends.value,showFrom=byId('event-showFrom').value;
    const title=collectLangInputs('event_title');
    if (!getLabel(title)) return alert('Enter an event title in at least one language.');
    if (!start || (end && end<=start)) return alert('Choose an end after the start.');
    if (showFrom && showFrom>(allDay.checked?start+'T23:59':start)) return alert('Announce this event on or before its start.');
    return save({id:event?.id||crypto.randomUUID(),title,start,end,showFrom,allDay:allDay.checked,
      description:collectLangInputs('event_details'),image_url:byId('eventImage').value.trim(),
      type:byId('eventType').value,is_visible:byId('eventVisible').checked});
  };
}

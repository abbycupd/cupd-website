/* Staff: who can scan and who can see the dashboard. Owners manage
   everyone; managers can add and remove baristas (at their own location if
   they are location-scoped). Staff sign in with their own Cupd. account. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  /* Role codes stay owner / manager / barista (shared with the app);
     people see Owner / Editor / Treats Staff. */
  var ROLES = {
    owner: 'Everything, including the team and billing.',
    manager: 'Edits the café page (story, menu, photos, hours, links) and publishes changes, sees insights, and sets up Treats rewards. No team or billing.',
    barista: 'For the counter: scans customers’ codes, adds stamps and redeems rewards, and sees their own recent stamps. Only useful with Cupd. Treats.',
  };
  var MATRIX = [
    ['edit and publish the café page', 1, 1, 0], ['see café insights', 1, 1, 0], ['set up Treats rewards', 1, 1, 0],
    ['scan, stamp and redeem (Treats)', 1, 1, 1], ['see Treats members and analytics', 1, 1, 0], ['reverse any stamp (30 days)', 1, 1, 0],
    ['undo own stamp (15 min)', 1, 1, 1], ['invite and remove people', 1, 0, 0], ['see the activity log', 1, 0, 0], ['manage Treats billing', 1, 0, 0],
  ];

  App.page({
    id: 'staff', title: 'Team', perm: 'staff', locationPicker: false,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.staff(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var owner = r.my_role === 'owner';
        var active = r.members.filter(function (m) { return m.status === 'active'; }), invited = r.members.filter(function (m) { return m.status === 'invited'; });
        el.innerHTML =
          '<section class="blk"><div class="blk-head"><h2>Your team</h2><p>' + U.plural(active.length, 'person', 'people') + (invited.length ? ' · ' + invited.length + ' invited' : '') + '</p></div>' +
          '<div class="toolbar"><button type="button" class="btn" id="st-add">Invite someone</button><span class="muted">Everyone signs in with their own Cupd. account. No shared passwords.</span></div>' +
          '<div class="tbl-wrap"><table class="tbl tbl-stack"><caption class="sr">team members</caption><thead><tr><th>Name</th><th>Role</th><th>Location</th><th>Since</th><th><span class="sr">actions</span></th></tr></thead><tbody>' +
          r.members.map(function (m) {
            var mine = m.id === r.me, manageable = !mine && m.role !== 'owner' && (owner || m.role === 'barista');
            return '<tr><td class="pri wide">' + U.esc(m.name || m.email) + (mine ? ' <span class="muted">(you)</span>' : '') + (m.name ? '<br><span class="muted">' + U.esc(m.email) + '</span>' : '') + '</td>' +
              '<td data-l="role">' + U.esc(U.role(m.role)) + (m.status === 'invited' ? ' <span class="status status-warn">invited</span>' : '') + '</td>' +
              '<td data-l="at">' + U.esc(m.location) + '</td><td data-l="since">' + U.esc(U.date(m.since)) + '</td>' +
              '<td>' + (manageable ? '<button type="button" class="link-btn" data-edit="' + U.esc(m.id) + '">Change</button> · <button type="button" class="link-btn" data-rm="' + U.esc(m.id) + '">' + (m.status === 'invited' ? 'Cancel invite' : 'Remove') + '</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div></section>' +
          '<section class="blk"><div class="blk-head"><h2>What each role can do</h2><p>Checked on every action, not just hidden on screen.</p></div>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Permission</th><th>Owner</th><th>Editor</th><th>Treats Staff</th></tr></thead><tbody>' +
          MATRIX.map(function (x) { return '<tr><td>' + U.esc(x[0]) + '</td>' + [1, 2, 3].map(function (i) { return '<td>' + (x[i] ? '✓' : '<span class="muted" aria-label="no">—</span>') + '</td>'; }).join('') + '</tr>'; }).join('') +
          '</tbody></table></div>' +
          '<p class="note">When someone leaves, remove them here. Their access ends straight away, including on a phone where the scanner is still open. Removing people never changes your café page.</p></section>';

        U.$('#st-add').addEventListener('click', function () { edit(null); });
        U.$$('[data-edit]', el).forEach(function (x) { x.addEventListener('click', function () { edit(find(x.getAttribute('data-edit'))); }); });
        U.$$('[data-rm]', el).forEach(function (x) { x.addEventListener('click', function () { remove(find(x.getAttribute('data-rm'))); }); });

        function find(id) { return r.members.filter(function (m) { return m.id === id; })[0]; }
        function roleOptions(current) {
          var roles = ['manager', 'barista'];
          return '<div class="radios" role="radiogroup" aria-label="role">' + roles.map(function (x) {
            return '<label><input type="radio" name="st-role" value="' + x + '"' + (x === (current || 'manager') ? ' checked' : '') + '>' + U.role(x) + '</label>';
          }).join('') + '</div><p class="note" id="st-role-d"></p>';
        }
        function locOptions(current) {
          if (b.location_scope) return '<p class="muted">' + U.esc(r.locations.filter(function (l) { return l.id === b.location_scope; })[0].name) + '</p>';
          if (r.locations.length < 2) return '';
          return '<select id="st-loc"><option value="">All locations</option>' + r.locations.map(function (l) { return '<option value="' + U.esc(l.id) + '"' + (l.id === current ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') + '</select>';
        }
        function edit(m) {
          var lo = locOptions(m && m.location_id);
          U.dialog({
            title: m ? 'Change ' + (m.name || m.email) : 'Invite someone',
            html: (m ? '' : '<div class="fld"><label for="st-email">Their email</label><input type="email" id="st-email" autocomplete="off" placeholder="name@example.com"><span class="hint">They’ll get an invite to join ' + U.esc(b.name) + ' with their Cupd. account, or to create one.' + (S.mode !== 'supabase' ? ' (Preview: no email is sent.)' : '') + '</span><span class="err" id="st-err" role="alert"></span></div>') +
              '<div class="fld"><span class="lbl">Role</span>' + roleOptions(m && m.role) + '</div>' +
              (lo ? '<div class="fld"><label for="st-loc">Which location</label>' + lo + '</div>' : ''),
            buttons: [{ label: 'Cancel', value: '', ghost: true }, { label: m ? 'Save' : 'Send invite', value: 'go', validate: true }],
            onOpen: function (d) {
              var desc = function () { U.$('#st-role-d', d).textContent = ROLES[(U.$('input[name="st-role"]:checked', d) || {}).value || 'manager']; };
              U.$$('input[name="st-role"]', d).forEach(function (x) { x.addEventListener('change', desc); }); desc();
              var e = U.$('#st-email', d); if (e) setTimeout(function () { e.focus(); }, 30);
            },
            validate: function (d) {
              var e = U.$('#st-email', d); if (!e) return true;
              var ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.value.trim());
              U.$('#st-err', d).textContent = ok ? '' : 'Enter an email address like name@example.com.';
              return ok;
            },
            read: function (d) {
              return { email: (U.$('#st-email', d) || {}).value, role: (U.$('input[name="st-role"]:checked', d) || {}).value,
                location: b.location_scope || ((U.$('#st-loc', d) || {}).value || null) };
            },
          }).then(function (res) {
            if (res.value !== 'go') return;
            var p = m ? S.updateMember(b.id, m.id, res.data.role, res.data.location) : S.invite(b.id, res.data.email, res.data.role, res.data.location);
            p.then(function (x) {
              if (!x.ok) return U.toast(S.message(x.code));
              U.toast(m ? 'Saved.' : 'Invite sent to ' + res.data.email.trim().toLowerCase() + '.'); ctx.render();
            });
          });
        }
        function remove(m) {
          U.dialog({
            title: m.status === 'invited' ? 'Cancel this invite?' : 'Remove ' + (m.name || m.email) + '?',
            html: '<p>' + (m.status === 'invited' ? 'The invite stops working.' : 'They lose access to ' + U.esc(b.name) + ' straight away. Their past changes and stamps stay in the history.') + '</p>',
            buttons: [{ label: 'Keep', value: '', ghost: true }, { label: m.status === 'invited' ? 'Cancel invite' : 'Remove', value: 'go', danger: true }],
          }).then(function (v) {
            if (v !== 'go') return;
            S.revokeMember(b.id, m.id).then(function (x) { if (!x.ok) return U.toast(S.message(x.code)); U.toast('Removed.'); ctx.render(); });
          });
        }
      });
    },
  });
})();

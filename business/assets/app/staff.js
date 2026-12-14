/* Team (contract §4, §5). Owners invite people by email. Everyone signs
   in with their own Cupd. account. The invitation link is only ever in
   the email: this page never shows it (except the private preview tool,
   which opens the email the backend would send). */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var ROLES = {
    owner: 'Everything: the profile, the team, Treats and billing. A café can have more than one owner.',
    editor: 'Edits the café profile, photos and menu, and sees insights. No team, Treats or billing.',
    barista: 'For the counter: scans Treats Cards, adds stamps, redeems rewards and sees their own recent stamps. Only useful with Cupd. Treats.',
  };
  /* Café-only launch (business_loyalty off): no Treats wording or column. */
  var ROLES_FREE = {
    owner: 'Everything: the profile, photos, menu and the team. A café can have more than one owner.',
    editor: 'Edits the café profile, photos and menu, and sees insights. Can’t manage the team.',
  };
  var MATRIX_FREE = [
    ['Edit the profile, photos and menu', 1, 1], ['See insights and profile history', 1, 1],
    ['Invite and remove people', 1, 0], ['See the activity log', 1, 0],
  ];
  var MATRIX = [
    ['Edit the profile, photos and menu', 1, 1, 0], ['See insights and profile history', 1, 1, 0],
    ['Scan, stamp and redeem (Treats)', 1, 0, 1], ['Undo their own stamp', 1, 0, 1], ['See their own recent stamps', 1, 0, 1],
    ['Set up the Treats card', 1, 0, 0], ['See all Treats activity and reverse any stamp', 1, 0, 0],
    ['Invite and remove people', 1, 0, 0], ['Manage Treats billing', 1, 0, 0], ['See the activity log', 1, 0, 0],
  ];
  function roleOptions(sel, treatsOn) {
    return (treatsOn ? ['owner', 'editor', 'barista'] : ['owner', 'editor']).map(function (r) {
      return '<label class="role-opt"><input type="radio" name="role" value="' + r + '"' + (r === sel ? ' checked' : '') + '><span><b>' + U.esc(U.role(r)) + '</b><small>' + U.esc((treatsOn ? ROLES : ROLES_FREE)[r]) + '</small></span></label>';
    }).join('');
  }

  App.page({
    id: 'staff', title: 'Team', perm: 'team.manage',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.teamList(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var owners = r.members.filter(function (m) { return m.role === 'owner'; }).length;
        /* Free seats (contract v2.4.0): 3 Owners and 2 Editors per café, counting open invitations. */
        var openInv = function (role) { return r.invitations.filter(function (i) { return i.role === role && new Date(i.expires_at) > new Date(); }).length; };
        var seats = { owner: owners + openInv('owner'), editor: r.members.filter(function (m) { return m.role === 'editor'; }).length + openInv('editor') };
        el.innerHTML =
          '<section class="blk"><div class="blk-head"><h2>' + U.esc(b.name) + ' team</h2><p>' + U.plural(r.members.length, 'person', 'people') + (r.invitations.length ? ' · ' + r.invitations.length + ' invited' : '') + '</p></div>' +
          '<div class="toolbar"><button type="button" class="btn" id="st-add">Invite by email</button><span class="muted">They sign in with their own Cupd. account, or create one with the same email. No shared passwords.</span></div>' +
          '<p class="muted" id="st-seats">Owners ' + seats.owner + ' of 3 · Editors ' + seats.editor + ' of 2, free. Open invitations count; expired or cancelled ones don’t.' + (ctx.treatsOn ? ' Treats Staff aren’t limited.' : '') + '</p>' +
          '<div class="tbl-wrap"><table class="tbl tbl-stack"><caption class="sr">Team members</caption><thead><tr><th>Person</th><th>Role</th><th>Joined</th><th><span class="sr">Actions</span></th></tr></thead><tbody>' +
          r.members.map(function (m) {
            var me = m.member_id === r.me, lastOwner = m.role === 'owner' && owners < 2;
            return '<tr><td class="pri wide">' + U.esc(m.display_name) + (me ? ' <span class="muted">(you)</span>' : '') + '<br><span class="muted">@' + U.esc(m.username) + '</span></td>' +
              '<td data-l="role">' + U.esc(U.role(m.role)) + '</td><td data-l="joined">' + U.esc(U.date(m.joined_at)) + '</td>' +
              '<td>' + (me ? (lastOwner ? '<span class="muted">Only owner</span>' : '<button type="button" class="link-btn" data-leave="' + U.esc(m.member_id) + '">Leave</button>')
                : '<button type="button" class="link-btn" data-role="' + U.esc(m.member_id) + '">Change role</button> · <button type="button" class="link-btn" data-rm="' + U.esc(m.member_id) + '"' + (lastOwner ? ' disabled' : '') + '>Remove</button>') + '</td></tr>';
          }).join('') +
          r.invitations.map(function (i) {
            return '<tr class="is-invite"><td class="pri wide">' + U.esc(i.email_masked) + '<br><span class="muted">Invited ' + U.esc(U.when(i.invited_at)) + ' · expires ' + U.esc(U.short(i.expires_at)) + '</span></td>' +
              '<td data-l="role">' + U.esc(U.role(i.role)) + ' <span class="status status-warn">invited</span></td><td data-l="joined">—</td>' +
              '<td><button type="button" class="link-btn" data-resend="' + U.esc(i.invitation_id) + '">Resend</button> · <button type="button" class="link-btn" data-revoke="' + U.esc(i.invitation_id) + '">Cancel</button>' +
              (S.dev ? ' · <button type="button" class="link-btn dev-only" data-mail="' + U.esc(i.invitation_id) + '">Open email (preview)</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (owners < 2 ? '<p class="note">You’re the only owner. Consider making a trusted partner an owner too, so someone can always manage ' + (ctx.treatsOn ? 'billing and ' : '') + 'the team.</p>' : '') + '</section>' +
          '<section class="blk"><div class="blk-head"><h2>What each role can do</h2><p>Checked by the server on every action, not just hidden on screen.</p></div>' +
          '<div class="tbl-wrap"><table class="tbl tbl-matrix"><thead><tr><th>Permission</th><th>Owner</th><th>Editor</th>' + (ctx.treatsOn ? '<th>Treats Staff</th>' : '') + '</tr></thead><tbody>' +
          (ctx.treatsOn ? MATRIX : MATRIX_FREE).map(function (x) { return '<tr><td>' + U.esc(x[0]) + '</td>' + (ctx.treatsOn ? [1, 2, 3] : [1, 2]).map(function (i) { return '<td class="c">' + (x[i] ? '<span aria-label="yes">✓</span>' : '<span class="muted" aria-label="no">–</span>') + '</td>'; }).join('') + '</tr>'; }).join('') +
          '</tbody></table></div></section>';

        function done(x, msg) { if (!x.ok) { U.toast(S.message(x.code)); return; } U.toast(msg); ctx.render(); }
        U.$('#st-add').addEventListener('click', function () {
          var err = '';
          (function ask(email, role) {
            U.dialog({ title: 'Invite someone to ' + b.name,
              html: (err ? '<div class="error-box" role="alert">' + U.esc(err) + '</div>' : '') +
                '<div class="fld"><label for="inv-em">Their email address</label><input type="email" id="inv-em" autocomplete="off" value="' + U.esc(email || '') + '" required><span class="hint">We email them a link that works for 7 days. They need a Cupd. account with this email to accept.</span></div>' +
                '<fieldset class="fld role-set"><legend class="lbl">Role</legend>' + roleOptions(role || (ctx.treatsOn ? 'barista' : 'editor'), ctx.treatsOn) + '</fieldset>',
              buttons: [{ label: 'Cancel', value: '', ghost: true }, { label: 'Send invitation', value: 'go' }],
              read: function (d) { var c = d.querySelector('input[name="role"]:checked'); return { email: d.querySelector('#inv-em').value.trim(), role: c ? c.value : (ctx.treatsOn ? 'barista' : 'editor') }; },
              onOpen: function (d) { setTimeout(function () { d.querySelector('#inv-em').focus(); }, 30); },
            }).then(function (res) {
              if (res.value !== 'go') return;
              S.inviteByEmail(b.id, res.data.email, res.data.role).then(function (x) {
                if (!x.ok) { err = S.message(x.code); return ask(res.data.email, res.data.role); }
                U.toast('Invitation sent to ' + res.data.email + '.'); ctx.render();
              });
            });
          })();
        });
        U.$$('[data-role]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var m = r.members.filter(function (x) { return x.member_id === btn.getAttribute('data-role'); })[0];
            U.dialog({ title: 'Change ' + m.display_name + '’s role', html: '<fieldset class="fld role-set"><legend class="lbl">Role</legend>' + roleOptions(m.role, ctx.treatsOn) + '</fieldset>',
              buttons: [{ label: 'Cancel', value: '', ghost: true }, { label: 'Save', value: 'go' }],
              read: function (d) { return d.querySelector('input[name="role"]:checked').value; } }).then(function (res) {
              if (res.value !== 'go' || res.data === m.role) return;
              S.setMemberRole(m.member_id, res.data).then(function (x) { done(x, m.display_name + ' is now ' + U.role(res.data) + '.'); });
            });
          });
        });
        U.$$('[data-rm], [data-leave]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var leave = btn.hasAttribute('data-leave'), id = btn.getAttribute(leave ? 'data-leave' : 'data-rm');
            var m = r.members.filter(function (x) { return x.member_id === id; })[0];
            U.dialog({ title: leave ? 'Leave ' + b.name + '?' : 'Remove ' + m.display_name + '?',
              html: '<p>' + (leave ? 'You’ll lose access to this café straight away. An owner can invite you back.' : U.esc(m.display_name) + ' loses access straight away. Their Cupd. account isn’t affected, and stamps they gave stay on customers’ cards.') + '</p>',
              buttons: [{ label: 'Cancel', value: '', ghost: true }, { label: leave ? 'Leave' : 'Remove', value: 'go', danger: true }] }).then(function (v) {
              if (v !== 'go') return;
              S.removeMember(id).then(function (x) { if (x.ok && leave) { location.replace('/business/app/cafes/'); return; } done(x, 'Removed.'); });
            });
          });
        });
        U.$$('[data-resend]', el).forEach(function (btn) { btn.addEventListener('click', function () { S.resendInvitation(btn.getAttribute('data-resend')).then(function (x) { done(x, 'Sent again. The new link works for 7 days.'); }); }); });
        U.$$('[data-revoke]', el).forEach(function (btn) { btn.addEventListener('click', function () { S.revokeInvitation(btn.getAttribute('data-revoke')).then(function (x) { done(x, 'Invitation cancelled. The link no longer works.'); }); }); });
        U.$$('[data-mail]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var m = S.dev.inviteEmail(btn.getAttribute('data-mail')); if (!m) return;
            U.dialog({ title: 'The invitation email (preview)', html: '<div class="mail-preview"><p class="muted">To: ' + U.esc(m.to) + '</p><p><b>You’re invited to help run ' + U.esc(m.cafe_name) + ' on Cupd.</b></p>' +
              '<p>' + U.esc(U.role(m.role)) + ' access. Sign in with your Cupd. account to accept. The link works for 7 days.</p><p><a class="btn btn-small" href="' + U.esc(m.link) + '">Accept the invitation</a></p></div>' +
              '<p class="note">Private preview only: no email is sent. Sign in as the invited person to accept.</p>' });
          });
        });
      });
    },
  });
})();

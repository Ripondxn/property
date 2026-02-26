// Copyright (c) 2026, Ripon Ahmed and contributors
// For license information, please see license.txt

// frappe.ui.form.on("List of Property", {
// 	refresh(frm) {

// 	},
// });

// Copyright (c) 2026, Ripon Ahmed and contributors
// For license information, please see license.txt
frappe.ui.form.on('List of Property', {
    refresh(frm) {
        // Add a custom button that shows the current document details
        frm.add_custom_button(__('Show Details'), function() {
            const docJson = JSON.stringify(frm.doc || {}, null, 2);
            frappe.msgprint({
                title: __('Document Details'),
                indicator: 'blue',
                message: `<pre style="white-space: pre-wrap;">${frappe.utils.escape_html(docJson)}</pre>`
            });
        });

        // Add tabs next to Show Details on the form page
        try {
            setupFormTabs(frm);
        } catch (e) {
            console.error('Error setting up form tabs', e);
        }
    }
});

function setupFormTabs(frm) {
    const $page = $(frm.page.wrapper);
    // avoid duplicate tabs
    if ($page.find('.property-form-tabs').length) return;

    const tabsHtml = `
        <div class="property-form-tabs" style="display:inline-block; margin-left:10px; vertical-align:middle;">
            <ul class="nav nav-tabs" style="margin-bottom:0;">
                <li class="active"><a href="#" data-toggle="tab" data-target="#form_tab_units">${__('Units')}</a></li>
                <li><a href="#" data-toggle="tab" data-target="#form_tab_rooms">${__('Rooms')}</a></li>
                <li><a href="#" data-toggle="tab" data-target="#form_tab_partitions">${__('Partitions')}</a></li>
            </ul>
            <div class="tab-content" style="min-width:300px; background:#fff; border:1px solid #e8e8e8; padding:8px;">
                <div id="form_tab_units" class="tab-pane active">${__('Loading...')}</div>
                <div id="form_tab_rooms" class="tab-pane">${__('Loading...')}</div>
                <div id="form_tab_partitions" class="tab-pane">${__('Loading...')}</div>
            </div>
        </div>
    `;

    // Append next to actions
    $page.find('.page-actions').first().append(tabsHtml);

    // Wire tab show event
    $page.find('.property-form-tabs .nav a').on('click', function(e) {
        e.preventDefault();
        const $a = $(this);
        const target = $a.attr('data-target');
        $a.tab('show');
        if (target === '#form_tab_units') {
            loadFormRelatedList('#form_tab_units', 'Unit', frm.doc.name);
        } else if (target === '#form_tab_rooms') {
            loadFormRelatedList('#form_tab_rooms', 'Room', frm.doc.name);
        } else if (target === '#form_tab_partitions') {
            loadFormRelatedList('#form_tab_partitions', 'Partition', frm.doc.name);
        }
    });

    // Load first tab
    loadFormRelatedList('#form_tab_units', 'Unit', frm.doc.name);
}

function loadFormRelatedList(containerSelector, doctype, property_name) {
    const $c = $(containerSelector);
    $c.html('<div class="text-muted">' + __('Loading {0}...', [__(doctype)]) + '</div>');

    // paging state stored per container
    const state = $c.data('paging') || {start: 0, page_length: 10, search: ''};
    $c.data('paging', state);

    // topbar: search + new
    const topbar = `<div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;"><div style="flex:1;margin-right:10px;"><input class="form-control input-sm rel-search" placeholder="Search ${doctype}"></div><div><button class="btn btn-primary btn-sm new-btn">+ New ${doctype}</button></div></div>`;
    $c.html(topbar + '<div class="rel-table"></div><div class="rel-pagination text-muted" style="margin-top:8px;"></div>');

    // new button
    $c.find('.new-btn').on('click', function() {
        frappe.new_doc(doctype, {property: property_name});
    });

    // search
    const $search = $c.find('.rel-search');
    $search.val(state.search);
    let searchTimeout;
    $search.on('input', function() {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(function() {
            state.search = $search.val();
            state.start = 0;
            loadFormRelatedList(containerSelector, doctype, property_name);
        }, 300);
    });

    // call server-side helper
    frappe.call({
        method: 'property.property.doctype.list_of_property.list_of_property.get_related',
        args: {doctype: doctype, property_name: property_name, start: state.start, page_length: state.page_length, search: state.search},
        callback: function(r) {
            const data = r.message || {rows: [], total: 0};
            const rows = data.rows || [];
            const total = data.total || 0;

            if (!rows.length) {
                $c.find('.rel-table').html('<div class="text-muted">' + __('No records found') + '</div>');
                $c.find('.rel-pagination').html('');
                return;
            }

            let table = '<table class="table table-condensed"><thead><tr>';
            table += '<th>#</th><th>Name</th><th>Title</th><th>Status</th><th>Owner</th><th>Actions</th>';
            table += '</tr></thead><tbody>';
            rows.forEach(function(row, i) {
                table += `<tr><td>${state.start + i + 1}</td><td><a href="#Form/${frappe.utils.encodeURIComponent(doctype)}/${frappe.utils.encodeURIComponent(row.name)}" target="_blank">${frappe.utils.escape_html(row.name)}</a></td><td>${frappe.utils.escape_html(row.title || '')}</td><td>${frappe.utils.escape_html(row.status || '')}</td><td>${frappe.utils.escape_html(row.owner || '')}</td><td><button class="btn btn-default btn-xs open-btn" data-name="${frappe.utils.escape_html(row.name)}">Open</button></td></tr>`;
            });
            table += '</tbody></table>';
            $c.find('.rel-table').html(table);

            // pagination
            const currentPage = Math.floor(state.start / state.page_length) + 1;
            const totalPages = Math.max(1, Math.ceil(total / state.page_length));
            const pagination = `<div>Page ${currentPage} of ${totalPages} &nbsp; <button class="btn btn-default btn-xs prev">Prev</button> <button class="btn btn-default btn-xs next">Next</button></div>`;
            $c.find('.rel-pagination').html(pagination);

            $c.find('.prev').on('click', function(){ if (state.start >= state.page_length) { state.start -= state.page_length; loadFormRelatedList(containerSelector, doctype, property_name); } });
            $c.find('.next').on('click', function(){ if (state.start + state.page_length < total) { state.start += state.page_length; loadFormRelatedList(containerSelector, doctype, property_name); } });

            $c.find('.open-btn').on('click', function() { const name = $(this).data('name'); frappe.set_route('Form', doctype, name); });
        },
        error: function(err) {
            console.error('Error calling get_related', err);
            $c.html('<div class="text-danger">' + __('Error loading {0}.', [__(doctype)]) + '</div>');
        }
    });
}

// Add a button to the List View page so it's visible at
// http://site1.local:8000/app/list-of-property
frappe.listview_settings['List of Property'] = {
    onload: function(listview) {
    console.log('List of Property listview script loaded');
        listview.page.add_inner_button(__('Show Details'), function() {
            const selected = listview.get_checked_items();
            if (!selected || !selected.length) {
                frappe.msgprint(__('Please select one or more records first.'));
                return;
            }

            // Fetch the selected documents and show their JSON
            frappe.call({
                method: 'frappe.client.get_list',
                args: {
                    doctype: 'List of Property',
                    filters: [['name', 'in', selected]],
                    fields: ['*']
                },
                callback: function(r) {
                    if (!r.message || !r.message.length) {
                        frappe.msgprint(__('No documents found.'));
                        return;
                    }

                    const html = r.message.map(function(doc) {
                        const json = JSON.stringify(doc, null, 2);
                        return `<h4>${frappe.utils.escape_html(doc.name || '')}</h4>` +
                            `<pre style="white-space: pre-wrap;">${frappe.utils.escape_html(json)}</pre>`;
                    }).join('<hr/>');

                    frappe.msgprint({
                        title: __('Selected Document Details'),
                        indicator: 'blue',
                        message: html,
                        wide: true
                    });
                }
            });
        });
    }
};

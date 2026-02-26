// List view script for List of Property
// Copyright (c) 2026, Ripon Ahmed and contributors
// For license information, please see license.txt

frappe.listview_settings['List of Property'] = {
    onload: function(listview) {
        console.log('List of Property listview script loaded (from _list.js)');
        listview.page.add_inner_button(__('Show Details'), function() {
            let selected = listview.get_checked_items();
            console.log('raw selected from listview.get_checked_items():', selected);

            if (!selected || !selected.length) {
                frappe.msgprint(__('Please select one or more records first.'));
                return;
            }

            // Handle cases where get_checked_items returns objects instead of names
            if (selected.length && typeof selected[0] === 'object') {
                selected = selected.map(function(item) { return item.name || item.value || item.id; }).filter(Boolean);
            }

            console.log('normalized selected names:', selected);
            frappe.msgprint({message: __('Selected: {0}', [selected.join(', ')]), indicator: 'blue'});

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
        // If route includes a specific property name (e.g. /app/list-of-property/Prop-ID-C52)
        try {
            const route = frappe.get_route();
            // route example: ["List", "List of Property", "Prop-ID-C52"]
            const property_name = route && route.length >= 3 ? route[2] : null;
            if (property_name) {
                setupPropertyTabs(listview, property_name);
            }
        } catch (e) {
            console.error('Error checking route for property tabs', e);
        }
    }
};

// Setup a simple tabbed UI below the list view page header
function setupPropertyTabs(listview, property_name) {
    const $wrapper = $(listview.page.wrapper);
    // Avoid inserting multiple times
    if ($wrapper.find('.property-tabs-container').length) return;

    const tabsHtml = `
        <div class="property-tabs-container">
            <ul class="nav nav-tabs property-tabs" role="tablist">
                <li class="active"><a href="#" data-toggle="tab" data-target="#prop_tab_units">${__('Units')}</a></li>
                <li><a href="#" data-toggle="tab" data-target="#prop_tab_rooms">${__('Rooms')}</a></li>
                <li><a href="#" data-toggle="tab" data-target="#prop_tab_partitions">${__('Partitions')}</a></li>
            </ul>
            <div class="tab-content property-tab-content" style="padding:10px; border:1px solid #e8e8e8; border-top: none;">
                <div id="prop_tab_units" class="tab-pane active">${__('Loading...')}</div>
                <div id="prop_tab_rooms" class="tab-pane">${__('Loading...')}</div>
                <div id="prop_tab_partitions" class="tab-pane">${__('Loading...')}</div>
            </div>
        </div>
    `;

    // Insert inline next to page action buttons (e.g. next to 'Show Details')
    const $btnGroup = $wrapper.find('.page-actions .btn-group').first();
    if ($btnGroup && $btnGroup.length) {
        // make the tabs container inline so it sits next to buttons
        $btnGroup.append($(tabsHtml).css({'display': 'inline-block', 'margin-left': '10px', 'vertical-align': 'middle'}));
    } else {
        // fallback: insert after page actions
        $wrapper.find('.page-actions').first().after(tabsHtml);
    }

    // Wire tab click to prevent default navigation and load content
    $wrapper.find('.property-tabs a').on('click', function (e) {
        e.preventDefault();
        const $a = $(this);
        const target = $a.attr('data-target');
        // show the tab via bootstrap
        $a.tab('show');
        if (target === '#prop_tab_units') {
            loadPropertyRelatedList('#prop_tab_units', 'Unit', property_name);
        } else if (target === '#prop_tab_rooms') {
            loadPropertyRelatedList('#prop_tab_rooms', 'Room', property_name);
        } else if (target === '#prop_tab_partitions') {
            loadPropertyRelatedList('#prop_tab_partitions', 'Partition', property_name);
        }
    });

    // Load the first tab immediately
    loadPropertyRelatedList('#prop_tab_units', 'Unit', property_name);
}

function loadPropertyRelatedList(containerSelector, doctype, property_name) {
    const $c = $(containerSelector);
    $c.html('<div class="text-muted">' + __('Loading {0}...', [__(doctype)]) + '</div>');

    // Assumption: related doctypes have a field that links to the property name.
    // We'll try common field names: 'property', 'parent_property', 'property_name'.
    const linkFields = ['property', 'parent_property', 'property_name', 'parent'];

    // Try each link field until we get results
    let tried = 0;

    function tryField(field) {
        tried++;
        frappe.call({
            method: 'frappe.client.get_list',
            args: {
                doctype: doctype,
                fields: ['name', 'title', 'owner'],
                filters: [[field, '=', property_name]],
                limit_page_length: 100
            },
            callback: function(r) {
                if (r.message && r.message.length) {
                    // render simple table
                    const rows = r.message.map(function(row) {
                        const title = row.title || row.name;
                        return `<tr><td>${frappe.utils.escape_html(row.name)}</td><td>${frappe.utils.escape_html(title)}</td><td>${frappe.utils.escape_html(row.owner || '')}</td></tr>`;
                    }).join('');

                    $c.html(`<div class="table-responsive"><table class="table table-condensed"><thead><tr><th>${__('Name')}</th><th>${__('Title')}</th><th>${__('Owner')}</th></tr></thead><tbody>${rows}</tbody></table></div>`);
                } else {
                    if (tried < linkFields.length) {
                        // try next field
                        tryField(linkFields[tried]);
                    } else {
                        $c.html('<div class="text-muted">' + __('No {0} found for this property.', [__(doctype)]) + '</div>');
                    }
                }
            },
            error: function(err) {
                console.error('Error loading related list', doctype, field, err);
                if (tried < linkFields.length) {
                    tryField(linkFields[tried]);
                } else {
                    $c.html('<div class="text-danger">' + __('Error loading {0}.', [__(doctype)]) + '</div>');
                }
            }
        });
    }

    tryField(linkFields[0]);
}


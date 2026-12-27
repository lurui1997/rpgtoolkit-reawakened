// Rowan's phone: BASIC DEMO!'s game menu (docs/design/basic-demo/phone-contract.md).
//
// The game_menu package runs this program as the menu. `context.screen` says which screen was asked for, and every
// change goes through the game's own party, inventory, equipment, settings and save operations.
//
// Each screen is a list of blocks (lines of text and buttons) built from the game's state when something changes, then
// split into pages. Buttons are ordinary UI items, so keyboard, controller and pointer work the same way.

local(phone) = { view: "home", first: "home", done: 0, dirty: 1, note: "", page: 0, member: 0, stack: 0, focus: "" }
local(page) = {}
local(box) = {}
local(act)
local(id)

if (context.screen == "items")
{
    phone.view = "items"
}
if (context.screen == "equipment")
{
    phone.view = "equipment"
}
if (context.screen == "abilities")
{
    phone.view = "party"
}
phone.first = phone.view
phoneOpen(box)

while (phone.done == 0)
{
    if (phone.dirty == 1)
    {
        phoneBuild(phone, page, box, context)
        phone.dirty = 0
        phoneDraw(phone, page, box)
    }
    phonePublish(phone, page, box)

    act = uiactivated()
    if (uicancelled())
    {
        phoneBack(phone)
    }
    else if (act >= 0)
    {
        id = page.items[act].id
        phonePress(phone, context, id)
    }
    if (phone.done == 0)
    {
        delay(0.016)
    }
}

phoneClose(box)
return 0

// ---- the shell -----------------------------------------------------------------------------------------------

// Keep what was drawn over the board, and draw into a canvas of our own so a half-drawn screen is never shown.
method phoneOpen(box)
{
    local(w)
    local(h)
    local(r)
    local(g)
    local(b)
    getres(w, h)
    box.sw = w
    box.sh = h
    box.w = 400
    if (w - 16 < box.w)
    {
        box.w = w - 16
    }
    box.h = h - 16
    box.x = (w - box.w) / 2
    box.y = 8
    box.font = getfontsize()
    getcolor(r, g, b)
    box.r = r
    box.g = g
    box.b = b
    box.wasOn = rendernowenabled()
    box.stash = 0
    if (cnvrendernow != 0)
    {
        box.stash = createcanvas(w, h)
        drawcanvas(cnvrendernow, 0, 0, w, h, box.stash)
    }
    rendernow(1)
    box.screen = cnvrendernow
    box.buffer = createcanvas(w, h)
}

method phoneClose(box)
{
    killcanvas(box.buffer)
    clear(box.screen)
    if (box.stash != 0)
    {
        drawcanvas(box.stash, 0, 0, box.sw, box.sh, box.screen)
        killcanvas(box.stash)
    }
    if (box.wasOn == 0)
    {
        rendernow(0)
    }
    fontsize(box.font)
    colorrgb(box.r, box.g, box.b)
}

method phoneInk(box, r, g, b, mono)
{
    if (settings.contrast == "high")
    {
        colorrgb(mono, mono, mono)
    }
    else
    {
        colorrgb(r, g, b)
    }
}

method phoneWrite(box, x, y, text, size)
{
    fontsize(size)
    pixeltext(x, y, text, box.buffer)
}

method phoneButton(box, x, y, w, h, label, value, enabled)
{
    if (enabled == 1)
    {
        phoneInk(box, 54, 62, 92, 0)
    }
    else
    {
        phoneInk(box, 32, 35, 48, 0)
    }
    fillrect(x, y, x + w - 1, y + h - 1, box.buffer)
    phoneInk(box, 150, 160, 200, 255)
    drawrect(x, y, x + w - 1, y + h - 1, box.buffer)
    if (enabled == 1)
    {
        phoneInk(box, 244, 245, 255, 255)
    }
    else
    {
        phoneInk(box, 150, 154, 172, 180)
    }
    phoneWrite(box, x + 10, y + (h - 18) / 2, label, 16)
    if (value != "")
    {
        fontsize(14)
        phoneWrite(box, x + w - 10 - gettextwidth(value), y + (h - 16) / 2, value, 14)
    }
}

// A screen is drawn once when it changes, which may take several ticks, and its buttons are published every tick.
// Publishing is kept short: a script runs 1000 instructions a tick, and a surface that takes longer is never shown to
// the player's input.
method phonePublish(phone, page, box)
{
    local(i)
    local(item)
    uibegin("phone-" + phone.view, "menu", box.x, box.y, box.w, box.h)
    for (i = 0; i < page.shown; i = i + 1)
    {
        item = page.items[i]
        uiitem(item.label, item.options)
    }
    uiend()
    // A screen remembers its focus. A question must always open on No, and an item on Use rather than Drop.
    if (phone.focus != "")
    {
        for (i = 0; i < page.shown; i = i + 1)
        {
            item = page.items[i]
            if (item.id == phone.focus)
            {
                uifocus(i)
                if (uiselection() == i)
                {
                    phone.focus = ""
                }
            }
        }
    }
}

// Draw a button and remember it for publishing.
method phonePlace(box, page, id, label, value, enabled, x, y, w, h)
{
    local(options)
    options = { id: id, value: value, enabled: enabled, bounds: { x: x, y: y, w: w, h: h } }
    if (id == "back")
    {
        options = { id: id, value: value, enabled: enabled, action: "cancel", bounds: { x: x, y: y, w: w, h: h } }
    }
    page.items[page.shown] = { id: id, label: label, options: options }
    page.shown = page.shown + 1
    phoneButton(box, x, y, w, h, label, value, enabled)
}

// The page's lines are drawn pixels, so publish them too as one disabled item a screen reader can read. It goes
// last: a screen remembers its focus by position, so an item that comes and goes must not sit above the buttons.
method phoneRead(phone, page, box)
{
    local(i)
    local(block)
    local(all) = ""
    for (i = 0; i < page.count; i = i + 1)
    {
        block = page.blocks[i]
        if (block.page == phone.page && block.kind == "text" && block.text != "")
        {
            all = all + block.text + " "
        }
    }
    all = all + phone.note
    if (all != "")
    {
        page.items[page.shown] = { id: "text", label: all, options: { id: "text", role: "text", enabled: 0, bounds: { x: box.x + 14, y: box.y + 48, w: box.w - 28, h: box.h - 108 } } }
        page.shown = page.shown + 1
    }
}

// Content is placed first, so it takes the focus first; Back is last.
method phoneDraw(phone, page, box)
{
    local(i)
    local(y)
    local(x)
    local(half)
    local(bottom)
    local(label)
    local(cell)
    local(block)

    bottom = box.y + box.h - 56
    half = (box.w - 36) / 2

    clear(box.buffer)
    phoneInk(box, 14, 15, 22, 0)
    fillrect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, box.buffer)
    phoneInk(box, 28, 32, 48, 0)
    fillrect(box.x + 6, box.y + 6, box.x + box.w - 7, box.y + box.h - 7, box.buffer)
    phoneInk(box, 150, 160, 200, 255)
    drawrect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, box.buffer)
    label = page.title
    fontsize(20)
    while (len(label) > 1 && gettextwidth(label) > box.w - 118)
    {
        label = left(label, len(label) - 1)
    }
    phoneInk(box, 244, 245, 255, 255)
    phoneWrite(box, box.x + 18, box.y + 14, label, 20)
    if (phone.note != "")
    {
        phoneInk(box, 255, 216, 134, 255)
        phoneWrite(box, box.x + 18, bottom + 2, phone.note, 12)
        a11yAnnounce(phone.note, 1)
    }

    page.items = {}
    page.shown = 0
    y = box.y + 48
    cell = 0
    for (i = 0; i < page.count; i = i + 1)
    {
        block = page.blocks[i]
        if (block.page == phone.page)
        {
            if (block.kind == "text")
            {
                phoneInk(box, 222, 225, 240, 255)
                phoneWrite(box, box.x + 18, y, block.text, 16)
                y = y + 20
            }
            if (block.kind == "row")
            {
                phonePlace(box, page, block.id, block.label, block.value, block.enabled, box.x + 14, y, box.w - 28, 30)
                y = y + 34
            }
            if (block.kind == "tile")
            {
                x = box.x + 14 + (cell % 2) * (half + 8)
                phonePlace(box, page, block.id, block.label, "", 1, x, y, half, 52)
                cell = cell + 1
                if (cell % 2 == 0)
                {
                    y = y + 60
                }
            }
        }
    }

    if (page.pages > 1)
    {
        phonePlace(box, page, "prev", "Previous", "", 1, box.x + 14, box.y + box.h - 36, 100, 26)
        phonePlace(box, page, "next", "Next", "", 1, box.x + box.w - 114, box.y + box.h - 36, 100, 26)
        phoneInk(box, 190, 194, 214, 255)
        phoneWrite(box, box.x + box.w / 2 - 30, box.y + box.h - 30, "Page " + (phone.page + 1) + " of " + page.pages, 12)
    }

    label = "Back"
    if (phone.view == phone.first)
    {
        label = "Close"
    }
    phonePlace(box, page, "back", label, "", 1, box.x + box.w - 92, box.y + 10, 78, 28)
    phoneRead(phone, page, box)

    canvasdrawpart(box.buffer, box.x, box.y, box.x, box.y, box.w, box.h, box.screen)
}

// ---- building a screen ----------------------------------------------------------------------------------------

method phoneAdd(page, block)
{
    local(height) = 20
    if (block.kind == "row")
    {
        height = 34
    }
    if (block.kind == "tile")
    {
        height = 0
        if (page.tiles % 2 == 0)
        {
            height = 60
        }
        page.tiles = page.tiles + 1
    }
    if (page.used + height > page.room && page.used > 0)
    {
        page.pages = page.pages + 1
        page.used = 0
    }
    page.used = page.used + height
    block.page = page.pages - 1
    page.blocks[page.count] = block
    page.count = page.count + 1
}

method phoneRow(page, id, label, value, enabled)
{
    phoneAdd(page, { kind: "row", id: id, label: label, value: value, enabled: enabled })
}

method phoneTile(page, id, label)
{
    phoneAdd(page, { kind: "tile", id: id, label: label })
}

method phoneLine(page, text)
{
    phoneAdd(page, { kind: "text", text: text })
}

// Break `text` into lines that fit the screen, splitting a word only when it is wider than a whole line.
method phoneText(page, box, text)
{
    local(rest) = "" + text
    local(line) = ""
    local(word)
    local(cut)
    local(width)
    width = box.w - 36
    fontsize(16)
    while (rest != "")
    {
        cut = instr(rest, " ")
        if (cut == 0)
        {
            word = rest
            rest = ""
        }
        else
        {
            word = left(rest, cut - 1)
            rest = mid(rest, cut + 1, len(rest) - cut)
        }
        if (line != "" && gettextwidth(line + " " + word) > width)
        {
            phoneLine(page, line)
            line = ""
        }
        while (len(word) > 1 && gettextwidth(word) > width)
        {
            cut = len(word) - 1
            while (cut > 1 && gettextwidth(left(word, cut)) > width)
            {
                cut = cut - 1
            }
            phoneLine(page, left(word, cut))
            word = mid(word, cut + 1, len(word) - cut)
        }
        if (line == "")
        {
            line = word
        }
        else
        {
            line = line + " " + word
        }
    }
    if (line != "")
    {
        phoneLine(page, line)
    }
}

method phoneBuild(phone, page, box, context)
{
    local(view) = phone.view
    page.blocks = {}
    page.count = 0
    page.pages = 1
    page.used = 0
    page.tiles = 0
    page.room = box.h - 108
    page.title = ""

    if (view == "home")
    {
        page.title = "Rowan's phone"
        phoneTile(page, "go:messages", "Messages")
        phoneTile(page, "go:quests", "Quests")
        phoneTile(page, "go:party", "Party")
        phoneTile(page, "go:items", "Items")
        phoneTile(page, "go:equipment", "Equipment")
        phoneTile(page, "go:saves", "Save/Load")
        phoneTile(page, "go:settings", "Settings")
    }
    if (view == "messages")
    {
        phoneMessages(page, box)
    }
    if (view == "quests")
    {
        phoneQuests(page, box)
    }
    if (view == "party")
    {
        phoneParty(page, box, context)
    }
    if (view == "items" || view == "item" || view == "info" || view == "who")
    {
        phoneItems(phone, page, box, context)
    }
    if (view == "equipment" || view == "slots" || view == "fit")
    {
        phoneEquipment(phone, page, box, context)
    }
    if (view == "saves" || view == "savepick" || view == "loadpick")
    {
        phoneSaves(phone, page, context)
    }
    if (view == "confirm")
    {
        page.title = "Are you sure?"
        phoneText(page, box, phone.question)
        phoneRow(page, "no", "No", "", 1)
        phoneRow(page, "yes", "Yes", "", 1)
    }
    if (view == "settings")
    {
        phoneSettings(page)
    }
    if (phone.page >= page.pages)
    {
        phone.page = page.pages - 1
    }
}

method phoneMessages(page, box)
{
    local(i)
    local(from)
    local(text)
    page.title = "Messages"
    for (i = 1; i <= phone_msg_count; i = i + 1)
    {
        from = splicevariables("<phone_msg_" + i + "_from>")
        text = splicevariables("<phone_msg_" + i + "_text>")
        phoneText(page, box, from + ": " + text)
        phoneLine(page, "")
    }
    if (phone_msg_count < 1)
    {
        phoneText(page, box, "No messages yet.")
    }
}

method phoneQuests(page, box)
{
    page.title = "Quests"
    if (quest_main_stage < 1)
    {
        phoneText(page, box, "Nothing to do. Enjoy it while it lasts.")
    }
    else
    {
        phoneText(page, box, "" + quest_main_title$)
        phoneLine(page, "")
        phoneText(page, box, "" + quest_main_objective$)
    }
    if (demo_herb_quest_stage == 1)
    {
        phoneLine(page, "")
        phoneText(page, box, "Herb errand: bring the shop a Moonleaf, a Redcap and a Sunbell from the woodland.")
    }
    if (demo_herb_quest_stage == 2)
    {
        phoneLine(page, "")
        phoneText(page, box, "Herb errand: done. Two potions richer.")
    }
}

method phoneParty(page, box, context)
{
    local(members) = context.party.members
    local(i)
    local(j)
    local(member)
    local(data)
    local(slot)
    local(move)
    page.title = "Party"
    for (i = 0; i < members.length; i = i + 1)
    {
        member = members[i]
        phoneLine(page, member.name + "   Lv " + member.level)
        phoneLine(page, "HP " + member.hp + "/" + member.maxhp + "   SMP " + member.smp + "/" + member.maxsmp)
        data = menucharacterdata(member.source, member.id)
        for (j = 0; j < data.specialmoves.length; j = j + 1)
        {
            slot = data.specialmoves[j]
            if (slot.available == 1)
            {
                move = battlemovedata(slot.file)
                if (move != null)
                {
                    phoneText(page, box, move.name + " (SMP " + move.smp + "): " + move.description)
                    if (move.menu == 0 && move.program != "")
                    {
                        phoneRow(page, "move:" + i + ":" + j, "Use " + move.name, "", 1)
                    }
                }
            }
        }
        phoneLine(page, "")
    }
}

// The held item `phone.stack` names, or null once none of it is left.
method phoneStack(phone, context)
{
    local(items) = context.inventory.items
    local(i)
    for (i = 0; i < items.length; i = i + 1)
    {
        if (items[i].id == phone.stack && items[i].quantity > 0)
        {
            return items[i]
        }
    }
    return null
}

method phoneItems(phone, page, box, context)
{
    local(items) = context.inventory.items
    local(members) = context.party.members
    local(entry)
    local(data)
    local(i)
    local(held) = 0
    page.title = "Items"
    if (phone.view != "items")
    {
        entry = phoneStack(phone, context)
        if (entry == null)
        {
            phone.view = "items"
        }
    }
    if (phone.view == "items")
    {
        phoneLine(page, "Gold " + context.inventory.gold)
        for (i = 0; i < items.length; i = i + 1)
        {
            if (items[i].quantity > 0)
            {
                phoneRow(page, "item:" + items[i].id, items[i].handle, "x" + items[i].quantity, 1)
                held = held + 1
            }
        }
        if (held == 0)
        {
            phoneText(page, box, "Your pockets are empty.")
        }
        return 0
    }
    // The name is a line of the screen, where a long one can wrap.
    page.title = "Item"
    phoneText(page, box, entry.handle)
    if (phone.view == "item")
    {
        phoneRow(page, "use", "Use", "x" + entry.quantity, 1)
        phoneRow(page, "info", "Info", "", 1)
        phoneRow(page, "drop", "Drop one", "", 1)
    }
    if (phone.view == "info")
    {
        data = menuitemdata(entry.source)
        phoneLine(page, "")
        phoneText(page, box, data.description)
    }
    if (phone.view == "who")
    {
        phoneLine(page, "Who is it for?")
        for (i = 0; i < members.length; i = i + 1)
        {
            phoneRow(page, "who:" + members[i].id, members[i].name, "HP " + members[i].hp + "/" + members[i].maxhp, 1)
        }
    }
}

method phoneSlotName(i)
{
    if (i == 0) { return "head" }
    if (i == 1) { return "neck" }
    if (i == 2) { return "right-hand" }
    if (i == 3) { return "left-hand" }
    if (i == 4) { return "body" }
    if (i == 5) { return "legs" }
    return "accessory-" + (i + 1)
}

method phoneSlotLabel(slot)
{
    if (slot == "head") { return "Head" }
    if (slot == "neck") { return "Neck" }
    if (slot == "right-hand") { return "Right hand" }
    if (slot == "left-hand") { return "Left hand" }
    if (slot == "body") { return "Body" }
    if (slot == "legs") { return "Legs" }
    return "Accessory " + mid(slot, 11, len(slot) - 10)
}

method phoneWorn(context, actorId, slot)
{
    local(worn) = context.inventory.equipment
    local(items) = context.inventory.items
    local(i)
    local(j)
    for (i = 0; i < worn.length; i = i + 1)
    {
        if (worn[i].actorId == actorId && worn[i].slot == slot)
        {
            for (j = 0; j < items.length; j = j + 1)
            {
                if (items[j].id == worn[i].itemId)
                {
                    return items[j].handle
                }
            }
        }
    }
    return ""
}

method phoneMember(context, actorId)
{
    local(members) = context.party.members
    local(i)
    for (i = 0; i < members.length; i = i + 1)
    {
        if (members[i].id == actorId)
        {
            return members[i]
        }
    }
    return null
}

// The same test the equipment owner makes: the item's slot, the member's slot and the wearer it allows.
method phoneFits(item, character, name, slot)
{
    local(i)
    local(allowed) = 1
    if (item.equipable != 1)
    {
        return 0
    }
    if (left(slot, 9) == "accessory")
    {
        if (item.slots.accessory != 1 || item.accessory == "" || character.accessoryslots[slot] != item.accessory)
        {
            return 0
        }
    }
    else
    {
        if (item.slots[slot] != 1 || character.bodyslots[slot] != 1)
        {
            return 0
        }
    }
    if (item.usedby == 1)
    {
        allowed = 0
        for (i = 0; i < item.allowed.length; i = i + 1)
        {
            if (item.allowed[i] == name)
            {
                allowed = 1
            }
        }
    }
    return allowed
}

method phoneEquipment(phone, page, box, context)
{
    local(members) = context.party.members
    local(items) = context.inventory.items
    local(member)
    local(character)
    local(worn)
    local(slot)
    local(data)
    local(i)
    local(found) = 0
    page.title = "Equipment"
    if (phone.view == "equipment")
    {
        for (i = 0; i < members.length; i = i + 1)
        {
            phoneRow(page, "member:" + members[i].id, members[i].name, "", 1)
        }
        return 0
    }
    member = phoneMember(context, phone.member)
    character = menucharacterdata(member.source, member.id)
    if (phone.view == "slots")
    {
        page.title = member.name
        for (i = 0; i < 16; i = i + 1)
        {
            slot = phoneSlotName(i)
            worn = phoneWorn(context, member.id, slot)
            // The six body slots always show; a named accessory slot shows once the character or an item uses it.
            if (i < 6 || worn != "" || character.accessoryslots[slot] != "")
            {
                if (worn == "")
                {
                    worn = "-"
                }
                phoneRow(page, "slot:" + slot, phoneSlotLabel(slot), worn, 1)
            }
        }
        return 0
    }
    page.title = member.name + ": " + phoneSlotLabel(phone.slot)
    if (phoneWorn(context, member.id, phone.slot) != "")
    {
        phoneRow(page, "remove", "Remove", phoneWorn(context, member.id, phone.slot), 1)
    }
    for (i = 0; i < items.length; i = i + 1)
    {
        if (items[i].quantity > 0)
        {
            data = menuitemdata(items[i].source)
            if (phoneFits(data, character, member.name, phone.slot) == 1)
            {
                phoneRow(page, "fit:" + items[i].id, items[i].handle, "x" + items[i].quantity, 1)
                found = found + 1
            }
        }
    }
    if (found == 0)
    {
        phoneText(page, box, "Nothing else fits.")
    }
}

// The save slots: the same `saved/<name>.sav` files the stock picker lists.
method phoneSlots(page, prefix)
{
    local(saves) = savelist()
    local(i)
    local(name)
    local(count) = 0
    for (i = 0; i < saves.length; i = i + 1)
    {
        name = saves[i].name
        if (len(name) > 10 && left(name, 6) == "saved/" && right(name, 4) == ".sav")
        {
            name = mid(name, 7, len(name) - 10)
            phoneRow(page, prefix + name, name, "", 1)
            count = count + 1
        }
    }
    return count
}

method phoneHasSave(wanted)
{
    local(saves) = savelist()
    local(i)
    for (i = 0; i < saves.length; i = i + 1)
    {
        if (saves[i].name == "saved/" + wanted + ".sav")
        {
            return 1
        }
    }
    return 0
}

method phoneSaves(phone, page, context)
{
    local(canSave) = context.menu.saveallowed
    if (phone.view == "saves")
    {
        page.title = "Save/Load"
        if (canSave == 1)
        {
            phoneRow(page, "go:savepick", "Save game", "", 1)
        }
        else
        {
            phoneRow(page, "nosave", "Save game", "not here", 0)
        }
        phoneRow(page, "go:loadpick", "Load game", "", 1)
        phoneRow(page, "quit", "Quit game", "", 1)
    }
    if (phone.view == "savepick")
    {
        page.title = "Save to"
        phoneRow(page, "new", "New save", "", canSave)
        phoneSlots(page, "over:")
    }
    if (phone.view == "loadpick")
    {
        page.title = "Load"
        if (phoneSlots(page, "load:") == 0)
        {
            phoneLine(page, "No saved games yet.")
        }
    }
}

method phoneSettings(page)
{
    local(entries) = settings.entries
    local(i)
    local(entry)
    page.title = "Settings"
    for (i = 0; i < entries.length; i = i + 1)
    {
        entry = entries[i]
        if (entry.kind == "range")
        {
            phoneRow(page, "down:" + entry.id, entry.label + " -", entry.displayvalue, 1)
            phoneRow(page, "up:" + entry.id, entry.label + " +", entry.displayvalue, 1)
        }
        else
        {
            phoneRow(page, "set:" + entry.id, entry.label, entry.displayvalue, 1)
        }
    }
    phoneRow(page, "reset", "Reset to Defaults", "", 1)
}

// ---- acting on a button ----------------------------------------------------------------------------------------

method phoneGo(phone, view)
{
    phone.view = view
    phone.focus = ""
    phone.page = 0
    phone.note = ""
    phone.dirty = 1
}

method phoneBack(phone)
{
    local(view) = phone.view
    if (view == phone.first)
    {
        phone.done = 1
        return 0
    }
    if (view == "item")
    {
        phoneGo(phone, "items")
    }
    else if (view == "info" || view == "who")
    {
        phoneGo(phone, "item")
    }
    else if (view == "slots")
    {
        phoneGo(phone, "equipment")
    }
    else if (view == "fit")
    {
        phoneGo(phone, "slots")
    }
    else if (view == "savepick" || view == "loadpick")
    {
        phoneGo(phone, "saves")
    }
    else if (view == "confirm")
    {
        phoneGo(phone, phone.from)
    }
    else
    {
        phoneGo(phone, "home")
    }
}

method phoneAsk(phone, question, yes, name)
{
    local(from) = phone.view
    phoneGo(phone, "confirm")
    phone.from = from
    phone.question = question
    phone.yes = yes
    phone.file = name
    phone.focus = "no"
}

method phoneSave(phone, name)
{
    local(saved) = save(name)
    // A save made here loads back to this point, so say only what stays true then.
    phoneGo(phone, "saves")
    if (saved == 1)
    {
        phone.note = "Saved as " + name + "."
    }
    else
    {
        phone.note = "The game could not be saved."
    }
}

method phoneResult(phone, result, done)
{
    phone.dirty = 1
    if (result.status == "complete")
    {
        phone.note = done
    }
    else
    {
        phone.note = result.error.message
    }
}

method phonePress(phone, context, id)
{
    local(cut)
    local(kind) = id
    local(arg) = ""
    local(entry)
    local(data)
    local(members)
    local(member)
    local(result)
    local(slot)
    local(move)
    local(number)
    local(name)

    cut = instr(id, ":")
    if (cut > 0)
    {
        kind = left(id, cut - 1)
        arg = mid(id, cut + 1, len(id) - cut)
    }

    if (kind == "back")
    {
        phoneBack(phone)
    }
    if (kind == "prev" || kind == "next")
    {
        if (kind == "next")
        {
            phone.page = phone.page + 1
        }
        else if (phone.page > 0)
        {
            phone.page = phone.page - 1
        }
        phone.note = ""
        phone.dirty = 1
    }
    if (kind == "go")
    {
        phoneGo(phone, arg)
    }
    if (kind == "item")
    {
        phone.stack = castnum(arg)
        phoneGo(phone, "item")
        phone.focus = "use"
    }
    if (kind == "use")
    {
        phoneGo(phone, "who")
    }
    if (kind == "info")
    {
        phoneGo(phone, "info")
    }
    if (kind == "drop")
    {
        entry = phoneStack(phone, context)
        data = menuitemdata(entry.source)
        phone.dirty = 1
        if (data.keyitem != 0)
        {
            phone.note = "Key items cannot be dropped"
        }
        else
        {
            name = entry.handle
            context.inventory.removeItem({ entryId: entry.id, amount: 1 })
            phoneGo(phone, "items")
            phone.note = "Dropped one " + name + "."
        }
    }
    if (kind == "who")
    {
        entry = phoneStack(phone, context)
        name = entry.handle
        result = context.inventory.use({ entryId: entry.id, actorId: castnum(arg) })
        phoneGo(phone, "items")
        phoneResult(phone, result, "Used " + name + ".")
    }
    if (kind == "member")
    {
        phone.member = castnum(arg)
        phoneGo(phone, "slots")
    }
    if (kind == "slot")
    {
        phone.slot = arg
        phoneGo(phone, "fit")
    }
    if (kind == "fit")
    {
        result = context.inventory.replace({ entryId: castnum(arg), actorId: phone.member, slot: phone.slot })
        phoneGo(phone, "slots")
        phoneResult(phone, result, "Equipped.")
    }
    if (kind == "remove")
    {
        result = context.inventory.removeEquipment({ actorId: phone.member, slot: phone.slot })
        phoneGo(phone, "slots")
        phoneResult(phone, result, "Removed.")
    }
    if (kind == "move")
    {
        cut = instr(arg, ":")
        members = context.party.members
        member = members[castnum(left(arg, cut - 1))]
        data = menucharacterdata(member.source, member.id)
        slot = data.specialmoves[castnum(mid(arg, cut + 1, len(arg) - cut))]
        move = battlemovedata(slot.file)
        executeprogram(move.program, { source: "" + member.handle, target: "" + member.handle })
        phone.note = "Used " + move.name + "."
        phone.dirty = 1
    }
    if (kind == "new")
    {
        // The player names the save. An empty answer is a cancel. A key already pressed, such as the Enter that chose
        // New save, must not answer the question before it is asked.
        clearbuffer()
        name = prompt("Save name")
        phone.dirty = 1
        if (name != "")
        {
            if (phoneHasSave(lcase(name)) == 1)
            {
                phoneAsk(phone, "Replace the saved game " + name + " with the game you are playing?", "save", name)
            }
            else
            {
                phoneSave(phone, name)
            }
        }
    }
    if (kind == "over")
    {
        phoneAsk(phone, "Replace the saved game " + arg + " with the game you are playing?", "save", arg)
    }
    if (kind == "load")
    {
        phoneAsk(phone, "Load " + arg + "? Progress since your last save will be lost.", "load", arg)
    }
    if (kind == "quit")
    {
        phoneAsk(phone, "Quit the game? Progress since your last save will be lost.", "quit", "")
    }
    if (kind == "no")
    {
        phoneBack(phone)
    }
    if (kind == "yes")
    {
        if (phone.yes == "save")
        {
            phoneSave(phone, phone.file)
        }
        if (phone.yes == "load")
        {
            // A successful load replaces the running game, this phone included; only a refusal comes back here.
            if (load(phone.file) != 1)
            {
                phoneGo(phone, "saves")
                phone.note = "That save could not be loaded."
            }
            else
            {
                phone.done = 1
            }
        }
        if (phone.yes == "quit")
        {
            phone.done = 1
            quitgame()
        }
    }
    if (kind == "set")
    {
        settings.cycle(arg)
        phone.dirty = 1
    }
    if (kind == "down" || kind == "up")
    {
        data = settings.entries
        for (number = 0; number < data.length; number = number + 1)
        {
            if (data[number].id == arg)
            {
                if (kind == "up")
                {
                    settings.adjust(arg, data[number].step)
                }
                else
                {
                    settings.adjust(arg, -data[number].step)
                }
            }
        }
        phone.dirty = 1
    }
    if (kind == "reset")
    {
        settings.reset()
        phone.dirty = 1
    }
}

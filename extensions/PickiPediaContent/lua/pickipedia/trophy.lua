-- Kept rabbitholes and bacon graphs: a person's shelf, and the Trophy case everyone's go to.
--
-- Skyler, #general, 18 Dec 2026: "a 'trophy page' of sorts for their rabbitholes and bacon graphs that can be
-- shared and viewed whenever", "displayed in a nice way that would make users proud to 'post' their graph or
-- rabbithole", and "some sort of score board where they can be posted too - like a public spot".
--
-- Rabbithole's ⭐ keep writes one {{Trophy}} line, as the person signed in (never a bot): onto
-- User:<them>/Rabbitholes, and, if they post it, onto Trophy case/shelf. A rabbithole's line names its songs
-- in order (song1, song2, ...) and who was followed to reach each (via2, via3, ...); a graph's, its link and
-- the two it runs between. Nothing here is counted from anywhere but those lines.
--
--   {{Trophy}}          card    one kept rabbithole or graph, as a card
--   {{Trophy case}}     case    the board (who has kept most, the deepest rabbitholes) and every card on a
--                               page of lines (Trophy case/shelf unless |from= says), newest first
--
-- This file is the module. Module:Trophy on the wiki is a shim that requires it. tests/check-trophy.lua checks
-- what needs no wiki: reading the lines and keeping score.

local p = {}

local SHELF = 'Trophy case/shelf'
local BOARD_ROWS = 5

local function trim( s )
	return ( ( s or '' ):gsub( '^%s*(.-)%s*$', '%1' ) )
end

local function callArgs( frame )
	local parent = frame:getParent()
	if parent then
		for _ in pairs( parent.args ) do
			return parent.args
		end
	end
	return frame.args
end

--- The {{Trophy}} calls in some wikitext, in the order written: each {name = value}. Rabbithole writes no
--- |, {, } or ] into a value, so a call is read as far as its first }}.
function p._calls( text )
	local out = {}
	for body in ( text or '' ):gmatch( '{{%s*[Tt]rophy%s*|(.-)}}' ) do
		local args = {}
		for part in ( body .. '|' ):gmatch( '(.-)|' ) do
			local k, v = part:match( '^%s*([%w_]+)%s*=(.*)$' )
			if k then
				args[ k ] = trim( v )
			end
		end
		table.insert( out, args )
	end
	return out
end

--- The songs of a kept rabbithole, in order: {{song, via}}, via being who was followed to reach it (nil for
--- the first, or where nobody was).
function p._songs( args )
	local songs = {}
	local i = 1
	while args[ 'song' .. i ] and args[ 'song' .. i ] ~= '' do
		local via = args[ 'via' .. i ]
		table.insert( songs, { song = args[ 'song' .. i ], via = ( via and via ~= '' ) and via or nil } )
		i = i + 1
	end
	return songs
end

--- The board, from the lines: who has kept the most (most first, then by name), and the deepest rabbitholes
--- (most songs first, then the earliest kept). At most BOARD_ROWS of each.
function p._board( calls )
	local kept, order = {}, {}
	local deep = {}
	for n, args in ipairs( calls ) do
		local by = args.by
		if by and by ~= '' then
			if not kept[ by ] then
				kept[ by ] = 0
				table.insert( order, by )
			end
			kept[ by ] = kept[ by ] + 1
		end
		if ( args.kind or 'rabbithole' ) == 'rabbithole' then
			local count = #p._songs( args )
			if count > 0 then
				table.insert( deep, { n = n, songs = count, args = args } )
			end
		end
	end
	local most = {}
	for _, by in ipairs( order ) do
		table.insert( most, { by = by, kept = kept[ by ] } )
	end
	table.sort( most, function ( a, b )
		if a.kept ~= b.kept then
			return a.kept > b.kept
		end
		return a.by < b.by
	end )
	table.sort( deep, function ( a, b )
		if a.songs ~= b.songs then
			return a.songs > b.songs
		end
		return a.n < b.n
	end )
	local function top( list )
		local out = {}
		for i = 1, math.min( BOARD_ROWS, #list ) do
			out[ i ] = list[ i ]
		end
		return out
	end
	return { most = top( most ), deepest = top( deep ) }
end

-- Wikitext from here on: a running wiki's.

local function plain( s )
	return mw.text.nowiki( s or '' )
end

-- A page's link, or its name as plain text where it can't be a title.
local function linked( name )
	if not name or name == '' then
		return ''
	end
	local t = mw.title.new( name )
	if not t then
		return plain( name )
	end
	return '[[' .. t.prefixedText .. '|' .. plain( name ) .. ']]'
end

-- A song by its page; one Rabbithole knew only by its CID is a recording, not a page.
local function songLink( name )
	if ( name or '' ):match( '^Qm%w+$' ) or ( name or '' ):match( '^baf%w+$' ) then
		return 'a recording'
	end
	return linked( name )
end

-- Whose it is: their own shelf, named as they are. It was their user page, which many have never made: a red
-- link, and no way from the Trophy case to anybody's shelf (Skyler, #rabbithole, 23 Dec 2026). ⭐ keep writes the
-- shelf before it posts here, so whoever has a card has one.
local function keeper( by )
	local t = mw.title.new( 'User:' .. by .. '/Rabbitholes' )
	return t and ( '[[' .. t.prefixedText .. '|' .. plain( by ) .. ']]' ) or plain( by )
end

-- Only our own pages and Rabbithole's: a kept link that goes elsewhere isn't drawn as one.
local function ours( link )
	link = trim( link )
	if link:match( '^/[%w/_%-%.]*%??[^%s%[%]]*$' ) then
		local server = mw.site.server
		return ( server:sub( 1, 2 ) == '//' and ( 'https:' .. server ) or server ) .. link
	end
	if link:match( '^https://pickipedia%.xyz/[^%s%[%]]*$' ) then
		return link
	end
	return nil
end

local function cardText( args )
	local kind = args.kind == 'graph' and 'graph' or 'rabbithole'
	local songs = p._songs( args )
	local title = trim( args.title )
	if title == '' then
		title = kind == 'graph' and ( trim( args.from ) .. ' to ' .. trim( args.to ) )
			or ( songs[ 1 ] and not songs[ 1 ].song:match( '^Qm%w+$' ) and not songs[ 1 ].song:match( '^baf%w+$' )
				and songs[ 1 ].song or 'A rabbithole' )
	end
	local out = { kind == 'graph' and '<div class="pp-trophy pp-trophy-graph">' or '<div class="pp-trophy pp-trophy-rabbithole">' }
	table.insert( out, '<div class="pp-trophy-kind">' .. ( kind == 'graph' and '🥓 bacon graph' or '🐇 rabbithole' ) .. '</div>' )
	table.insert( out, '<div class="pp-trophy-title">' .. plain( title ) .. '</div>' )
	local said = {}
	if args.by and args.by ~= '' then
		table.insert( said, 'kept by ' .. keeper( args.by ) )
	end
	if kind == 'rabbithole' and #songs > 0 then
		table.insert( said, #songs == 1 and '1 song' or ( #songs .. ' songs' ) )
	end
	if args.block and args.block:match( '^%d+$' ) then
		table.insert( said, 'block ' .. mw.language.getContentLanguage():formatNum( tonumber( args.block ) ) )
	elseif args.saved and args.saved ~= '' then
		table.insert( said, plain( args.saved ) )
	end
	if #said > 0 then
		table.insert( out, '<div class="pp-trophy-said">' .. table.concat( said, ' · ' ) .. '</div>' )
	end
	if kind == 'rabbithole' and #songs > 0 then
		-- One line of markup: a newline between the spans would have the parser wrap them in a paragraph.
		local chain = {}
		for i, s in ipairs( songs ) do
			if i > 1 then
				table.insert( chain, '<span class="pp-trophy-via">' .. ( s.via and ( '→ ' .. linked( s.via ) .. ' →' ) or '→' ) .. '</span>' )
			end
			table.insert( chain, '<span class="pp-trophy-song">' .. songLink( s.song ) .. '</span>' )
		end
		table.insert( out, '<div class="pp-trophy-chain">' .. table.concat( chain, ' ' ) .. '</div>' )
	elseif kind == 'graph' and trim( args.from ) ~= '' then
		-- Between two pickers, or one picker's company (no |to=).
		local chain = '<span class="pp-trophy-song">' .. linked( args.from ) .. '</span>'
		if trim( args.to ) ~= '' then
			chain = chain .. ' <span class="pp-trophy-via">↔</span> <span class="pp-trophy-song">' .. linked( args.to ) .. '</span>'
		end
		table.insert( out, '<div class="pp-trophy-chain">' .. chain .. '</div>' )
	end
	if args.note and args.note ~= '' then
		table.insert( out, '<div class="pp-trophy-note">' .. plain( args.note ) .. '</div>' )
	end
	local go = ours( args.play or args.link or '' )
	if go then
		table.insert( out, '<div class="pp-trophy-go">[' .. go .. ' ' .. ( kind == 'graph' and '▶ open the graph' or '▶ play it' ) .. ']</div>' )
	end
	table.insert( out, '</div>' )
	return table.concat( out, '\n' )
end

--- {{Trophy|kind=…|title=…|by=…|block=…|song1=…|via2=…|song2=…|…|play=…}}: one card.
function p.card( frame )
	return cardText( callArgs( frame ) )
end

--- {{Trophy case}}: the board, then every card on the shelf, newest first.
function p.case( frame )
	local args = callArgs( frame )
	local from = trim( args.from )
	local page = mw.title.new( from ~= '' and from or SHELF )
	local text = page and page:getContent() or ''
	local calls = p._calls( text )
	local out = { '<div class="pp-trophy-case">' }
	if from ~= '' and from ~= SHELF then
		table.insert( out, '<div class="pp-trophy-said">Everyone\'s are in the [[Trophy case]].</div>' )
	end
	if #calls == 0 then
		table.insert( out, '<div class="pp-trophy-empty">Nothing kept here yet. In Rabbithole, ⭐ keep beside your rabbithole puts it here.</div></div>' )
		return table.concat( out, '\n' )
	end
	local board = p._board( calls )
	table.insert( out, '<div class="pp-trophy-board">' )
	table.insert( out, '<div class="pp-trophy-board-col"><div class="pp-trophy-board-head">Kept the most</div>' )
	for i, row in ipairs( board.most ) do
		table.insert( out, '<div class="pp-trophy-board-row"><span class="pp-trophy-rank">' .. i .. '</span> '
			.. keeper( row.by ) .. ' <span class="pp-trophy-score">' .. row.kept .. '</span></div>' )
	end
	table.insert( out, '</div>' )
	if #board.deepest > 0 then
		table.insert( out, '<div class="pp-trophy-board-col"><div class="pp-trophy-board-head">Deepest rabbitholes</div>' )
		for i, row in ipairs( board.deepest ) do
			local name = trim( row.args.title )
			if name == '' then
				name = p._songs( row.args )[ 1 ].song
				if name:match( '^Qm%w+$' ) or name:match( '^baf%w+$' ) then
					name = 'A rabbithole'
				end
			end
			table.insert( out, '<div class="pp-trophy-board-row"><span class="pp-trophy-rank">' .. i .. '</span> ' .. plain( name )
				.. ( row.args.by and row.args.by ~= '' and ( ', ' .. plain( row.args.by ) ) or '' )
				.. ' <span class="pp-trophy-score">' .. row.songs .. ' songs</span></div>' )
		end
		table.insert( out, '</div>' )
	end
	table.insert( out, '</div>' )
	table.insert( out, '<div class="pp-trophy-shelf">' )
	for i = #calls, 1, -1 do
		table.insert( out, cardText( calls[ i ] ) )
	end
	table.insert( out, '</div></div>' )
	return table.concat( out, '\n' )
end

return p

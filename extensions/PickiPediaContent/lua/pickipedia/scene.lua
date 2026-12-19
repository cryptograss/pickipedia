-- Scene: a scene's page, drawn from the file the Scene Dumb keeps for it.
--
-- A scene is a place and the people who pick there: St. Pete, Nashville, Asheville. Its page is for
-- somebody standing in that town wondering what to do tonight, and this week (Justin, VersionControl:
-- Contemplations/Scene metadata ingestion, 18 Dec 2026: "a focus on near-term calendar"). So the page
-- leads with tonight, then the days ahead, then the nights that stand every week, then the rooms.
--
-- Nothing here is looked up or decided. tools/scene_dumb.py reads the rooms' own calendars and the wiki's
-- own pages and keeps one file a scene, Module:Scene/<Scene>.json; this draws that file. The only thing
-- it works out for itself is what day it is there, from the clock and the scene's time zone, so that
-- "tonight" is tonight whenever the page is read. A page using it is parsed again when the hour turns.
-- "Tonight" lasts until three in the morning: a show that started at ten is still tonight at one.
--
-- This file is the module. Module:Scene on the wiki is a shim that requires it, so that what runs is what
-- was reviewed (as lua/pickipedia/studio.lua). It has been one since 19 Dec 2026, when this file and its
-- stylesheet were deployed; before that it held a copy of the first drawing, with its styles written out.
--
-- No look is stated here. Every part of the page has a class, each written whole and in double quotes, and
-- each has its rule in resources/ext.pickipediaContent.css ("a scene's page"); night's colours for them are
-- one rule in resources/night/night.less. tests/check-classes.php holds the two files to each other and
-- refuses a style attribute written in this one.

local p = {}

local DATA = 'Module:Scene/'

local ZONES = { -- hours east of UTC in winter, and whether the clocks change (tools/scene_dumb.py's table)
	['America/New_York'] = { -5, true }, ['America/Detroit'] = { -5, true },
	['America/Kentucky/Louisville'] = { -5, true }, ['America/Indiana/Indianapolis'] = { -5, true },
	['America/Chicago'] = { -6, true }, ['America/Denver'] = { -7, true }, ['America/Boise'] = { -7, true },
	['America/Phoenix'] = { -7, false }, ['America/Los_Angeles'] = { -8, true },
	['America/Anchorage'] = { -9, true }, ['Pacific/Honolulu'] = { -10, false },
	['UTC'] = { 0, false }, ['Etc/UTC'] = { 0, false },
}

local DAYS = { [0] = 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday' }
local MONTHS = { 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
	'October', 'November', 'December' }

---------------------------------------------------------------------------------------------------------
-- Days, counted from 1 January 1970, with no help from the box's own clock or zone.
---------------------------------------------------------------------------------------------------------

local function daysFromCivil( y, m, d )
	if m <= 2 then y = y - 1 end
	local era = math.floor( y / 400 )
	local yoe = y - era * 400
	local mp = ( m + 9 ) % 12
	local doy = math.floor( ( 153 * mp + 2 ) / 5 ) + d - 1
	local doe = yoe * 365 + math.floor( yoe / 4 ) - math.floor( yoe / 100 ) + doy
	return era * 146097 + doe - 719468
end

local function civilFromDays( z )
	z = z + 719468
	local era = math.floor( z / 146097 )
	local doe = z - era * 146097
	local yoe = math.floor( ( doe - math.floor( doe / 1460 ) + math.floor( doe / 36524 )
		- math.floor( doe / 146096 ) ) / 365 )
	local y = yoe + era * 400
	local doy = doe - ( 365 * yoe + math.floor( yoe / 4 ) - math.floor( yoe / 100 ) )
	local mp = math.floor( ( 5 * doy + 2 ) / 153 )
	local d = doy - math.floor( ( 153 * mp + 2 ) / 5 ) + 1
	local m = mp < 10 and mp + 3 or mp - 9
	if m <= 2 then y = y + 1 end
	return y, m, d
end

local function weekday( days ) return ( days + 4 ) % 7 end -- 0 is Sunday

local function dayOf( text )
	local y, m, d = tostring( text or '' ):match( '^(%d%d%d%d)-(%d%d)-(%d%d)' )
	if not y then return nil end
	return daysFromCivil( tonumber( y ), tonumber( m ), tonumber( d ) )
end

local function nthSunday( y, m, n )
	local first = daysFromCivil( y, m, 1 )
	return first + ( 7 - weekday( first ) ) % 7 + 7 * ( n - 1 )
end

-- Hours east of UTC in a zone, at an hour counted from 1970 in UTC; nil for a zone not in the table.
local function offsetAt( zone, utcHours )
	local z = ZONES[zone]
	if not z then return nil end
	if not z[2] then return z[1] end
	local y = civilFromDays( math.floor( utcHours / 24 ) )
	local start = nthSunday( y, 3, 2 ) * 24 + 2 - z[1]
	local finish = nthSunday( y, 11, 1 ) * 24 + 1 - z[1]
	if utcHours >= start and utcHours < finish then return z[1] + 1 end
	return z[1]
end

-- What day and hour it is in a zone: { day = days from 1970, hour = 0..23 }. `stamp` ("YYYY-MM-DD HH",
-- UTC) is the hour. Template:Scene hands it in from {{CURRENTHOUR}} and its kin, which is also what tells
-- the parser the page is good only until the hour turns (a module's own look at the clock does not).
local function nowIn( zone, stamp )
	stamp = ( stamp and stamp ~= '' ) and stamp or mw.getContentLanguage():formatDate( 'Y-m-d H' )
	local y, m, d, h = stamp:match( '^(%d+)-(%d+)-(%d+)[ T](%d+)' )
	if not y then return nil end
	local utcHours = daysFromCivil( tonumber( y ), tonumber( m ), tonumber( d ) ) * 24 + tonumber( h )
	local offset = offsetAt( zone, utcHours )
	if not offset then return nil end
	local hours = utcHours + offset
	return { day = math.floor( hours / 24 ), hour = hours % 24 }
end

---------------------------------------------------------------------------------------------------------
-- Words
---------------------------------------------------------------------------------------------------------

local function esc( text ) return mw.text.nowiki( tostring( text or '' ) ) end

local function fold( text )
	return ( mw.ustring.lower( tostring( text or '' ) ):gsub( '&', ' and ' ):gsub( '[^%w]+', ' ' )
		:gsub( '^%s+', '' ):gsub( '%s+$', '' ) )
end

local function clock( hhmm )
	local h, m = tostring( hhmm or '' ):match( '^(%d%d):(%d%d)$' )
	if not h then return '' end
	h = tonumber( h )
	local half = h < 12 and 'am' or 'pm'
	local twelve = h % 12
	if twelve == 0 then twelve = 12 end
	if m == '00' then return twelve .. ' ' .. half end
	return twelve .. ':' .. m .. ' ' .. half
end

local function dayWords( days, short )
	local y, m, d = civilFromDays( days )
	if short then return DAYS[weekday( days )]:sub( 1, 3 ) .. ' ' .. d .. ' ' .. MONTHS[m]:sub( 1, 3 ) end
	return DAYS[weekday( days )] .. ' ' .. d .. ' ' .. MONTHS[m]
end

local function isoOf( days )
	local y, m, d = civilFromDays( days )
	return string.format( '%04d-%02d-%02d', y, m, d )
end

local function plural( n, one, many )
	return n .. ' ' .. ( n == 1 and one or ( many or one .. 's' ) )
end

local function wikilink( page, label )
	return '[[:' .. page .. '|' .. ( label or esc( page ) ) .. ']]'
end

local function extlink( url, label )
	if type( url ) ~= 'string' or not url:match( '^https?://[^%s%[%]<>"|{}]+$' ) then return label end
	return '[' .. url .. ' ' .. label .. ']'
end

-- A name that may not be a page yet, as a link: only where it can be a title at all. It comes from a
-- listing, and a bracket or a bar in it would be read as markup.
local function redlink( name )
	name = tostring( name or '' )
	if name == '' or name:find( '[%[%]{}|<>#\n]' ) then return esc( name ) end
	return '[[' .. name .. ']]'
end

-- The class names given that are not false or nil, as one attribute's worth.
local function classes( ... )
	local names = {}
	for i = 1, select( '#', ... ) do
		local name = select( i, ... )
		if name then names[#names + 1] = name end
	end
	return table.concat( names, ' ' )
end

local function span( class, inner ) return '<span class="' .. class .. '">' .. inner .. '</span>' end
local function div( class, inner ) return '<div class="' .. class .. '">' .. inner .. '</div>' end
local function block( inner ) return '<div>' .. inner .. '</div>' end

-- A word on a ground of its own: what kind of night it is, or (status) what became of it.
local function chip( text, status )
	return span( classes( "pp-scene-chip", status and "pp-scene-chip--status" ), text )
end

-- A small label in capitals; rust where it heads something, grey where it only says.
local function kicker( text, rust )
	return span( classes( "pp-scene-kicker", rust and "pp-scene-kicker--rust" ), text )
end

-- How much is on that day, as a height: tenths of the busiest day, each a class of its own.
local BAR = { "pp-scene-bar-1", "pp-scene-bar-2", "pp-scene-bar-3", "pp-scene-bar-4", "pp-scene-bar-5",
	"pp-scene-bar-6", "pp-scene-bar-7", "pp-scene-bar-8", "pp-scene-bar-9", "pp-scene-bar-10" }

---------------------------------------------------------------------------------------------------------
-- The file
---------------------------------------------------------------------------------------------------------

local function list( value ) -- a loaded array as a plain table (a loaded one will not sort or count)
	local out = {}
	if type( value ) == 'table' then
		for _, item in ipairs( value ) do out[#out + 1] = item end
	end
	return out
end

local function load( scene )
	local ok, data = pcall( mw.loadJsonData, DATA .. scene .. '.json' )
	if not ok or type( data ) ~= 'table' then return nil end
	local cols = list( data.cols )
	local sources = list( data.sources )
	local rows = {}
	for _, event in ipairs( list( data.events ) ) do
		local row = {}
		for i, name in ipairs( cols ) do row[name] = event[i] end
		row.known = list( row.known )
		row.day = dayOf( row.date )
		if row.venue_page == '=' then row.venue_page = row.venue end -- kept short in the file
		if not row.kind or row.kind == '' then row.kind = 'show' end
		local source = sources[( tonumber( row.src ) or -1 ) + 1]
		row.url = row.url or ''
		if row.url:sub( 1, 1 ) == '/' and source and source.base then row.url = source.base .. row.url end
		if row.day then rows[#rows + 1] = row end
	end
	return { raw = data, rows = rows, sources = sources, venues = list( data.venues ),
		standing = list( data.standing ), festivals = list( data.festivals ), pickers = list( data.pickers ),
		leads = list( data.leads ), unplaced = list( data.unplaced ), meta = data.meta or {}, tz = data.tz or '' }
end

---------------------------------------------------------------------------------------------------------
-- One night, as a line
---------------------------------------------------------------------------------------------------------

local KIND = { jam = 'JAM', ['song circle'] = 'CIRCLE', ['open mic'] = 'OPEN MIC', dance = 'DANCE',
	residency = 'RESIDENCY', workshop = 'WORKSHOP', ['concert series'] = 'SERIES', festival = 'FEST' }

local function nightLine( row, big, noVenue )
	local title = esc( row.title )
	if row.status == 'cancelled' then title = '<s>' .. title .. '</s>' end
	local name
	if row.page and row.page ~= '' then
		name = wikilink( row.page, title )
	else
		name = extlink( row.url, title )
	end
	local bits = { span( "pp-scene-name", name ) }
	if row.page and row.page ~= '' and row.url ~= '' then bits[#bits + 1] = extlink( row.url, '↗' ) end
	if KIND[row.kind] then bits[#bits + 1] = chip( KIND[row.kind] ) end
	for _, known in ipairs( row.known ) do
		bits[#bits + 1] = span( "pp-nowrap", span( "pp-scene-star", '★' ) .. ' ' .. wikilink( known ) )
	end
	if row.status == 'sold out' then bits[#bits + 1] = chip( 'SOLD OUT', true ) end
	if row.status == 'cancelled' then bits[#bits + 1] = chip( 'CANCELLED', true ) end
	if row.status == 'postponed' then bits[#bits + 1] = chip( 'POSTPONED', true ) end
	local where = {}
	if not noVenue and row.venue and row.venue ~= '' then
		where[#where + 1] = ( row.venue_page and row.venue_page ~= '' )
			and wikilink( row.venue_page, esc( row.venue ) ) or esc( row.venue )
	end
	if row.price and row.price ~= '' then
		if fold( row.price ) == 'free' then
			where[#where + 1] = span( "pp-scene-free", 'free' )
		else
			where[#where + 1] = esc( row.price )
		end
	end
	if #where > 0 then
		bits[#bits + 1] = span( "pp-scene-where", table.concat( where, ' · ' ) )
	end
	local time = clock( row.start )
	local ours = KIND[row.kind] or #row.known > 0 -- a jam or a session, or a picker with a page here
	return div( classes( "pp-scene-night", big and "pp-scene-night--big", ours and "pp-scene-night--ours" ),
		span( classes( "pp-scene-time", "pp-scene-night-time" ), time ~= '' and time or '·' )
		.. span( "pp-scene-night-what", table.concat( bits, ' ' ) ) )
end

local function nightsOn( rows, day )
	local out = {}
	for _, row in ipairs( rows ) do
		if row.day == day then out[#out + 1] = row end
	end
	return out
end

---------------------------------------------------------------------------------------------------------
-- The page's parts
---------------------------------------------------------------------------------------------------------

local function masthead( args, file, now, scene )
	local out = {}
	local place = {}
	for _, key in ipairs( { 'region', 'state', 'country' } ) do
		if args[key] and args[key] ~= '' and not ( key == 'country' and args[key] == 'USA' ) then
			place[#place + 1] = esc( args[key] )
		end
	end
	out[#out + 1] = block( kicker( 'A music scene' .. ( #place > 0 and ' · ' .. table.concat( place, ' · ' ) or '' ), true ) )
	if args.blurb and args.blurb ~= '' then
		out[#out + 1] = div( "pp-scene-blurb", args.blurb )
	end
	if args.includes and args.includes ~= '' then
		out[#out + 1] = div( "pp-scene-aside", '<i>Takes in </i>' .. args.includes )
	end
	if args.genres and args.genres ~= '' then
		out[#out + 1] = div( "pp-scene-aside", '<i>You\'ll hear </i>' .. esc( args.genres ) )
	end
	if file then
		local ahead = 0
		for _, row in ipairs( file.rows ) do
			if now and row.day >= now.night then ahead = ahead + 1 end
		end
		local stats = {}
		if now and ahead > 0 then stats[#stats + 1] = plural( ahead, 'night' ) .. ' ahead' end
		if #file.venues > 0 then stats[#stats + 1] = plural( #file.venues, 'room' ) end
		if #file.standing > 0 then stats[#stats + 1] = plural( #file.standing, 'standing night' ) end
		if #file.festivals > 0 then stats[#stats + 1] = plural( #file.festivals, 'festival' ) end
		if #file.pickers > 0 then stats[#stats + 1] = plural( #file.pickers, 'picker' ) end
		if #stats > 0 then out[#out + 1] = div( "pp-scene-stats", kicker( table.concat( stats, '  ·  ' ) ) ) end
	end
	if now then
		local hour = now.hour
		local part = hour < 5 and 'the small hours' or hour < 12 and 'morning' or hour < 17 and 'afternoon'
			or hour < 21 and 'evening' or 'night'
		out[#out + 1] = div( classes( "pp-scene-aside", "pp-scene-now" ),
			'It\'s ' .. dayWords( now.day ) .. ', ' .. part .. ' in ' .. esc( scene ) .. '.' )
	end
	local inner = table.concat( out )
	-- While nobody has verified the scene's box, say so the way the verify button counts it: an element
	-- whose class is bot-proposal and nothing else (PickiPediaVerification, PageHooks.php).
	if args.status == 'proposed' then inner = '<div class="bot-proposal">' .. inner .. '</div>' end
	return div( "pp-scene-masthead", inner )
end

-- Fourteen days at a glance: a bar for how much is on, a note for a jam, a star for a picker we know.
local function glance( file, now, days )
	local counts, most = {}, 1
	for offset = 0, days - 1 do
		local day = now.night + offset
		local on = nightsOn( file.rows, day )
		local jam, star = false, false
		for _, row in ipairs( on ) do
			if KIND[row.kind] then jam = true end
			if #row.known > 0 then star = true end
		end
		counts[offset] = { n = #on, jam = jam, star = star }
		if #on > most then most = #on end
	end
	local boxes = {}
	for offset = 0, days - 1 do
		local day = now.night + offset
		local c = counts[offset]
		local y, m, d = civilFromDays( day )
		local height = c.n == 0 and 0 or math.max( 1, math.floor( c.n / most * 10 + 0.5 ) ) -- in tenths
		local marks = ( c.jam and '♪' or '' ) .. ( c.star and '★' or '' )
		local inner = span( "pp-scene-day-name", DAYS[weekday( day )]:sub( 1, 3 ):upper() )
			.. span( "pp-scene-day-date", tostring( d ) )
			.. span( "pp-scene-day-bar", height > 0 and span( classes( "pp-scene-bar", BAR[height] ), '' ) or '' )
			.. span( "pp-scene-day-count", c.n > 0 and tostring( c.n ) or '·' )
			.. span( "pp-scene-day-marks", marks )
		boxes[#boxes + 1] = span( classes( "pp-scene-day", offset == 0 and "pp-scene-day--tonight" ),
			'[[#' .. ( offset == 0 and 'Tonight' or 'd' .. isoOf( day ) ) .. '|' .. inner .. ']]' )
	end
	return div( "pp-scene-glance", table.concat( boxes ) )
		.. div( "pp-scene-legend", kicker( 'the bar is how much is on  ·  ♪ a jam or session  ·  ★ a picker with a page here' ) )
end

local function tonight( file, now )
	local on = nightsOn( file.rows, now.night )
	local out = { '\n== Tonight ==\n' }
	out[#out + 1] = div( "pp-scene-subhead", kicker( dayWords( now.night ) .. '  ·  ' .. plural( #on, 'night' ) .. ' on', true ) )
	if #on == 0 then
		out[#out + 1] = div( "pp-scene-note",
			'Nothing on the calendars we read for tonight. That is not the same as nothing on: see the rooms below.' )
	else
		local lines = {}
		for _, row in ipairs( on ) do lines[#lines + 1] = nightLine( row, true ) end
		out[#out + 1] = div( "pp-scene-nights", table.concat( lines ) )
	end
	return table.concat( out )
end

local function ahead( file, now, days )
	local cards = {}
	for offset = 1, days - 1 do
		local day = now.night + offset
		local on = nightsOn( file.rows, day )
		if #on > 0 then
			local lines = {}
			for _, row in ipairs( on ) do lines[#lines + 1] = nightLine( row, false ) end
			cards[#cards + 1] = div( "pp-scene-card",
				'<span id="d' .. isoOf( day ) .. '"></span>'
				.. div( "pp-scene-card-head",
					span( "pp-scene-card-day", ( offset == 1 and 'Tomorrow · ' or '' ) .. dayWords( day ) )
					.. kicker( plural( #on, 'night' ) ) )
				.. table.concat( lines ) )
		end
	end
	if #cards == 0 then return '' end
	return '\n== The days ahead ==\n' .. div( "pp-scene-days", table.concat( cards ) )
end

local WEEK = { 1, 2, 3, 4, 5, 6, 0 } -- Monday first, as weekday()

local function standing( file, now )
	if #file.standing == 0 then return '' end
	local byDay, loose = {}, {}
	for _, night in ipairs( file.standing ) do
		local wd = tonumber( night.wd ) or -1
		if wd >= 0 then
			local key = ( wd + 1 ) % 7 -- the file counts Monday 0; weekday() counts Sunday 0
			byDay[key] = byDay[key] or {}
			table.insert( byDay[key], night )
		else
			loose[#loose + 1] = night
		end
	end
	local function line( night )
		local bits = { span( "pp-scene-name", wikilink( night.page, esc( night.name ) ) ) }
		if night.proposed then bits[#bits + 1] = kicker( 'unverified' ) end
		local small = {}
		if night.venue and night.venue ~= '' then
			small[#small + 1] = ( night.venue_page and night.venue_page ~= '' )
				and wikilink( night.venue_page, esc( night.venue ) ) or esc( night.venue )
		end
		if night.genre and night.genre ~= '' then small[#small + 1] = esc( night.genre ) end
		if night.recurrence and fold( night.recurrence ) ~= 'weekly' then small[#small + 1] = esc( night.recurrence ) end
		if night.admission and night.admission ~= '' then small[#small + 1] = esc( night.admission ) end
		local time = clock( night.start )
		return div( "pp-scene-standing",
			( time ~= '' and span( "pp-scene-time", time ) .. ' ' or '' )
			.. table.concat( bits, ' ' )
			.. ( #small > 0 and div( "pp-scene-detail", table.concat( small, ' · ' ) ) or '' ) )
	end
	local cols = {}
	for _, wd in ipairs( WEEK ) do
		local nights = byDay[wd] or {}
		local lines = {}
		for _, night in ipairs( nights ) do lines[#lines + 1] = line( night ) end
		local today = now and weekday( now.night ) == wd
		cols[#cols + 1] = div( classes( "pp-scene-weekday", today and "pp-scene-weekday--tonight" ),
			block( kicker( DAYS[wd] .. ( today and ' · tonight' or '' ), today ) )
			.. ( #lines > 0 and table.concat( lines ) or div( "pp-scene-none", '·' ) ) )
	end
	local out = '\n== Every week ==\n' .. div( "pp-scene-week", table.concat( cols ) )
	if #loose > 0 then
		local lines = {}
		for _, night in ipairs( loose ) do lines[#lines + 1] = line( night ) end
		out = out .. div( "pp-scene-loose", kicker( 'no weekday on its page yet' ) .. table.concat( lines ) )
	end
	return out
end

local READERS = { dostuff = 'a listing\'s feed', tribe = 'its own events feed', ical = 'its calendar file',
	squarespace = 'its own site\'s feed', jsonld = 'its page\'s markup', rhp = 'its own show list',
	pattern = 'its page, by the pattern its wiki page carries' }

local function rooms( file )
	if #file.venues == 0 then return '' end
	local cards = {}
	for _, room in ipairs( file.venues ) do
		local head = { span( "pp-scene-room-name", wikilink( room.page, esc( room.name ) ) ) }
		if room.proposed then head[#head + 1] = kicker( 'unverified' ) end
		local lines = {}
		local what = {}
		if room.type and room.type ~= '' then what[#what + 1] = esc( room.type ) end
		if room.city and room.city ~= '' then what[#what + 1] = esc( room.city ) end
		if #what > 0 then lines[#lines + 1] = block( kicker( table.concat( what, ' · ' ) ) ) end
		local where = {}
		if room.address and room.address ~= '' then where[#where + 1] = esc( room.address ) end
		if room.phone and room.phone ~= '' then where[#where + 1] = esc( room.phone ) end
		if #where > 0 then lines[#lines + 1] = div( "pp-scene-where", table.concat( where, ' · ' ) ) end
		local links = {}
		if room.website and room.website ~= '' then links[#links + 1] = extlink( room.website, 'site' ) end
		if room.calendar and room.calendar ~= '' then links[#links + 1] = extlink( room.calendar, 'calendar' ) end
		local count = tonumber( room.count ) or 0
		if count > 0 then
			links[#links + 1] = span( "pp-scene-ahead", plural( count, 'night' ) .. ' ahead' )
		elseif room.reader and room.reader ~= '' then
			links[#links + 1] = span( "pp-scene-muted", 'nothing listed just now' )
		elseif room.calendar and room.calendar ~= '' then
			links[#links + 1] = span( "pp-scene-muted", 'a calendar no machine reads' )
		else
			links[#links + 1] = span( "pp-scene-muted", 'no calendar on its page yet' )
		end
		lines[#lines + 1] = div( "pp-scene-room-links", table.concat( links, ' · ' ) )
		cards[#cards + 1] = div( "pp-scene-room", block( table.concat( head, ' ' ) ) .. table.concat( lines ) )
	end
	return '\n== Rooms ==\n' .. div( "pp-scene-rooms", table.concat( cards ) )
end

local function festivals( file )
	if #file.festivals == 0 then return '' end
	local lines = {}
	for _, fest in ipairs( file.festivals ) do
		local bits = { span( "pp-scene-fest-name", wikilink( fest.page, esc( fest.name ) ) ) }
		if fest.proposed then bits[#bits + 1] = kicker( 'unverified' ) end
		local small = {}
		for _, edition in ipairs( list( fest.editions ) ) do
			local first, last = dayOf( edition.start ), dayOf( edition.finish or edition['end'] )
			if first then
				small[#small + 1] = wikilink( edition.page, dayWords( first, true )
					.. ( ( last and last ~= first ) and ' – ' .. dayWords( last, true ) or '' ) )
			end
		end
		if #small == 0 and fest.month and fest.month ~= '' then small[#small + 1] = 'usually ' .. esc( fest.month ) end
		if fest.venue and fest.venue ~= '' then small[#small + 1] = esc( fest.venue ) end
		if fest.city and fest.city ~= '' then small[#small + 1] = esc( fest.city ) end
		if fest.website and fest.website ~= '' then small[#small + 1] = extlink( fest.website, 'site' ) end
		lines[#lines + 1] = div( "pp-scene-fest",
			table.concat( bits, ' ' ) .. ' ' .. span( "pp-scene-where", table.concat( small, ' · ' ) ) )
	end
	return '\n== Festivals ==\n' .. table.concat( lines )
end

local function pickers( file, scene )
	if #file.pickers == 0 then return '' end
	local names = {}
	for _, name in ipairs( file.pickers ) do names[#names + 1] = span( "pp-nowrap", wikilink( name ) ) end
	return '\n== Pickers ==\n' .. div( "pp-scene-subhead", kicker( plural( #names, 'picker' ) .. ' whose page says ' .. esc( scene ) ) )
		.. div( "pp-scene-names", table.concat( names, ' ' .. span( "pp-scene-muted", '·' ) .. ' ' ) )
end

local function toLearn( file, args, scene )
	local out = {}
	if #file.leads > 0 then
		local lines = {}
		for _, lead in ipairs( file.leads ) do
			lines[#lines + 1] = '\n* ' .. wikilink( lead.page, esc( lead.name ) )
				.. ( ( lead.url and lead.url ~= '' ) and ' · ' .. extlink( lead.url, 'what was sent' ) or '' )
		end
		out[#out + 1] = block( kicker( 'sent in, waiting to be read' ) ) .. table.concat( lines ) .. '\n'
	end
	if #file.unplaced > 0 then
		local names = {}
		for _, room in ipairs( file.unplaced ) do
			names[#names + 1] = span( "pp-nowrap", redlink( room.name ) .. ' '
				.. span( "pp-scene-tally", '(' .. plural( tonumber( room.nights ) or 0, 'night' ) .. ')' ) )
		end
		out[#out + 1] = div( "pp-scene-learn", kicker( 'named by a listing, with no page of that name yet' ) )
			.. div( "pp-scene-names", table.concat( names, ' ' .. span( "pp-scene-muted", '·' ) .. ' ' ) )
			.. div( "pp-scene-hint", 'A page or a redirect of exactly that name puts its nights in the room.' )
	end
	local form = args.form
	if form and form ~= '' then
		out[#out + 1] = div( "pp-scene-tip", span( "pp-scene-tip-pill", form ) )
	end
	if #out == 0 then return '' end
	return '\n== Rooms to learn ==\n' .. table.concat( out )
end

local function colophon( file )
	local lines = {}
	for _, source in ipairs( file.sources ) do
		local bits = { wikilink( source.page ) }
		bits[#bits + 1] = extlink( source.url, 'its calendar' )
		if source.reader and source.reader ~= '' then
			bits[#bits + 1] = 'read from ' .. ( READERS[source.reader] or esc( source.reader ) )
				.. ( source.feed ~= source.url and ' (' .. extlink( source.feed, 'the feed' ) .. ')' or '' )
			bits[#bits + 1] = plural( tonumber( source.kept ) or 0, 'night' ) .. ' kept of ' .. ( tonumber( source.found ) or 0 )
		else
			bits[#bits + 1] = span( "pp-scene-muted", 'not read' )
		end
		if source.read and source.read ~= '' then bits[#bits + 1] = esc( ( source.read:gsub( 'T', ' ' ):gsub( ':%d%dZ$', ' UTC' ) ) ) end
		if source.notes and source.notes ~= '' then bits[#bits + 1] = span( "pp-scene-muted", esc( source.notes ) ) end
		lines[#lines + 1] = '\n* ' .. table.concat( bits, ' · ' )
	end
	local meta = file.meta
	local stamp = {}
	if meta.block then stamp[#stamp + 1] = 'block ' .. mw.getContentLanguage():formatNum( tonumber( meta.block ) ) end
	if meta.read then stamp[#stamp + 1] = esc( ( tostring( meta.read ):gsub( 'T', ' ' ):gsub( ':%d%dZ$', ' UTC' ) ) ) end
	return '\n== How this page is made ==\n'
		.. 'The calendar above is read by [[PickiPedia:Scene Dumb|the Scene Dumb]], a program that reads and decides nothing. '
		.. 'It reads each room at the one address its page gives as its calendar, and the scene\'s own listings named on this page, '
		.. 'and copies what they say. Fix a wrong night at its source; add a room by giving its page a calendar.'
		.. ( #stamp > 0 and ' Last read at ' .. table.concat( stamp, ', ' ) .. '.' or '' )
		.. table.concat( lines ) .. '\n'
end

---------------------------------------------------------------------------------------------------------
-- Entry points
---------------------------------------------------------------------------------------------------------

local function argsOf( frame )
	local args = {}
	local parent = frame:getParent()
	for _, source in ipairs( { parent and parent.args or {}, frame.args } ) do
		for key, value in pairs( source ) do
			if type( value ) == 'string' then value = mw.text.trim( value ) end
			if value ~= '' then args[key] = value end
		end
	end
	return args
end

-- {{#invoke:Scene|page}}: the whole of a scene's page under its lead.
function p.page( frame )
	local args = argsOf( frame )
	local scene = args.scene or args.name or mw.title.getCurrentTitle().text
	local file = load( scene )
	local zone = ( file and file.tz ~= '' ) and file.tz or args.timezone or ''
	local now = nowIn( zone, args.now )
	if now then now.night = now.hour < 3 and now.day - 1 or now.day end
	local out = { masthead( args, file, now, scene ) }
	if not file then
		out[#out + 1] = div( "pp-scene-note",
			'No calendar has been read for this scene yet. [[PickiPedia:Scene Dumb|The Scene Dumb]] reads it once the scene\'s rooms have pages.' )
		return div( "pp-scene", table.concat( out ) )
	end
	if not now then
		out[#out + 1] = div( "pp-scene-note",
			'This scene\'s page gives no time zone the calendar can be laid on (timezone=).' )
	else
		local first = dayOf( file.meta.from ) or now.night
		local left = first + ( tonumber( file.meta.days ) or 14 ) - now.night -- days of the file still ahead
		if left < 1 then
			-- The file ends before tonight: the Dumb has not run. Say so; an empty "Tonight" would be a lie.
			out[#out + 1] = div( "pp-scene-note",
				'The calendars were last read for ' .. dayWords( first ) .. ' and the days after it, and those days are past. '
				.. 'Nothing is shown for tonight until [[PickiPedia:Scene Dumb|the Scene Dumb]] reads them again.' )
		else
			local days = math.max( 1, math.min( tonumber( args.days ) or 14, left ) )
			out[#out + 1] = glance( file, now, days )
			out[#out + 1] = tonight( file, now )
			out[#out + 1] = ahead( file, now, days )
		end
		out[#out + 1] = standing( file, now )
	end
	out[#out + 1] = rooms( file )
	out[#out + 1] = festivals( file )
	out[#out + 1] = pickers( file, scene )
	out[#out + 1] = toLearn( file, args, scene )
	out[#out + 1] = colophon( file )
	-- One element round the whole page: the stylesheet names the page's inks on it, once.
	return div( "pp-scene", table.concat( out ) .. '\n' )
end

-- {{#invoke:Scene|room|scene=Nashville}}: what's coming up at one room, for its own page.
function p.room( frame )
	local args = argsOf( frame )
	local scene = args.scene
	if not scene then return '' end
	local file = load( scene )
	if not file then return '' end
	local room = args.room or args.venue or mw.title.getCurrentTitle().text
	local now = nowIn( file.tz, args.now )
	if not now then return '' end
	now.night = now.hour < 3 and now.day - 1 or now.day
	local limit = tonumber( args.limit ) or 12
	local lines, more, last = {}, 0, nil
	for _, row in ipairs( file.rows ) do
		if row.venue_page == room and row.day >= now.night then
			if #lines < limit * 2 then
				if row.day ~= last then
					last = row.day
					lines[#lines + 1] = div( "pp-scene-here-day", kicker( row.day == now.night and 'Tonight' or dayWords( row.day, true ), true ) )
				end
				lines[#lines + 1] = nightLine( row, false, true )
			else
				more = more + 1
			end
		end
	end
	if #lines == 0 then return '' end
	return div( classes( "pp-scene", "pp-scene-here" ), block( kicker( 'Coming up here' ) ) .. table.concat( lines )
		.. ( more > 0 and div( "pp-scene-hint", 'and ' .. more .. ' more on ' .. wikilink( scene, esc( scene ) .. '\'s page' ) ) or '' )
		.. div( "pp-scene-here-foot", 'Read from the room\'s own calendar by [[PickiPedia:Scene Dumb|the Scene Dumb]].' ) )
end

-- For the tests, and for anything that wants the arithmetic.
p._daysFromCivil, p._civilFromDays, p._weekday, p._offsetAt, p._nowIn, p._clock = daysFromCivil, civilFromDays,
	weekday, offsetAt, nowIn, clock

return p

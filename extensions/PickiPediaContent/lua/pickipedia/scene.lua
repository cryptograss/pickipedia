-- Scene: a scene's page, drawn from the file the Scene Dumb keeps for it.
--
-- A scene is a place and the people who pick there: St. Pete, Nashville, Asheville. Its page is for
-- somebody standing in that town wondering what to do tonight, and this week (Justin, VersionControl:
-- Contemplations/Scene metadata ingestion, 18 Dec 2026: "a focus on near-term calendar"). So the page
-- leads with the week's weather in one small row, then tonight, then tomorrow, the days ahead, the
-- nights that stand every week, and the rooms. What the scene is, in words, comes after all of that
-- (Justin, #jams-and-events, 20 Dec 2026: "No need for the city description up top - lead with what's up
-- tonight"); the strip of fourteen days that headed the page is gone ("It's nice to have a visual, but it
-- doesn't carry enough useful data to work well"). Tonight's and tomorrow's bands and pickers are shown,
-- with their pictures and their bacon graphs, where the wiki has them.
--
-- Nothing here is looked up or decided. tools/scene_dumb.py reads the rooms' own calendars and the wiki's
-- own pages and keeps one file a scene, Module:Scene/<Scene>.json; this draws that file. The only thing
-- it works out for itself is what day it is there, from the clock and the scene's time zone, so that
-- "tonight" is tonight whenever the page is read. A page using it is parsed again when the hour turns.
-- "Tonight" lasts until three in the morning: a show that started at ten is still tonight at one.
--
-- One line of a calendar is an event on the page: "Sunday 20 December · 7 events", "15 coming up" beside
-- a room. The tool's own word for one is a night, and the page said "7 nights on" of a day until Justin
-- asked what those were (#jams-and-events, 20 Dec 2026). What the tool calls standing nights are recurring
-- nights here: most are weekly, and some monthly or seasonal.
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
		leads = list( data.leads ), unplaced = list( data.unplaced ), meta = data.meta or {}, tz = data.tz or '',
		faces = type( data.faces ) == 'table' and data.faces or {},
		tallies = type( data.tallies ) == 'table' and data.tallies or {},
		weather = type( data.weather ) == 'table' and data.weather or nil }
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

-- What the scene is, in words: where, what it takes in, what you'll hear, a sentence, and the count. Near the
-- foot of the page, not its head (Justin, 20 Dec 2026).
local function about( args, file, now )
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
		if now and ahead > 0 then stats[#stats + 1] = plural( ahead, 'event' ) .. ' coming up' end
		if #file.venues > 0 then stats[#stats + 1] = plural( #file.venues, 'room' ) end
		if #file.standing > 0 then stats[#stats + 1] = plural( #file.standing, 'recurring night' ) end
		if #file.festivals > 0 then stats[#stats + 1] = plural( #file.festivals, 'festival' ) end
		if #file.pickers > 0 then stats[#stats + 1] = plural( #file.pickers, 'picker' ) end
		if #stats > 0 then out[#out + 1] = div( "pp-scene-stats", kicker( table.concat( stats, '  ·  ' ) ) ) end
	end
	local inner = table.concat( out )
	-- While nobody has verified the scene's box, say so the way the verify button counts it: an element
	-- whose class is bot-proposal and nothing else (PickiPediaVerification, PageHooks.php).
	if args.status == 'proposed' then inner = '<div class="bot-proposal">' .. inner .. '</div>' end
	return '\n== The scene ==\n' .. div( "pp-scene-about", inner )
end

---------------------------------------------------------------------------------------------------------
-- The weather: the National Weather Service's forecast for the scene's point, as the file copies it
-- (tools/scene_dumb.py, read_weather). Each period is { name, start ("YYYY-MM-DD HH", there), daytime (1 or
-- 0), the high or the low, the weather in words, the forecast in a sentence, the NWS's icon's name, the
-- chance of rain }. A period is shown until the next one begins: the file is written when the forecast
-- changes, the page is drawn every hour, and an hour that has gone by is not weather.
---------------------------------------------------------------------------------------------------------

local function hoursOf( stamp )
	local day = dayOf( stamp )
	local h = tostring( stamp or '' ):match( '^%d%d%d%d%-%d%d%-%d%d (%d%d)' )
	if not day or not h then return nil end
	return day * 24 + tonumber( h )
end

-- The periods not yet over, each as a table: name, start (hours from 1970, there), day (the start's day),
-- daytime, temp, words, text, icon, pop.
local function forecast( file, now )
	local weather = file.weather
	if not weather or not now then return {} end
	local all = {}
	for _, period in ipairs( list( weather.periods ) ) do
		local start = hoursOf( period[2] )
		if start then
			local daytime = period[3] == 1
			-- A night's period that begins after midnight ("Overnight") is the night before's, as "Tonight" is.
			local day = math.floor( start / 24 )
			if not daytime and start % 24 < 12 then day = day - 1 end
			all[#all + 1] = { name = tostring( period[1] or '' ), start = start, day = day, daytime = daytime, temp = tostring( period[4] or '' ), words = tostring( period[5] or '' ),
				text = tostring( period[6] or '' ), icon = tostring( period[7] or '' ), pop = tonumber( period[8] ) }
		end
	end
	local at = now.day * 24 + now.hour
	local live = {}
	for i, period in ipairs( all ) do
		local finish = all[i + 1] and all[i + 1].start or period.start + 12
		if finish > at then live[#live + 1] = period end
	end
	return live
end

-- The NWS's own icon, as a sign: its name says what it draws (forecast.weather.gov/newimages; "n" before it
-- is the night's). Its picture is not drawn: no reader is sent to another's server for one.
-- Each is written to be drawn in colour (U+FE0F after the ones a font may draw as a letter).
local SIGNS = { skc = '☀️', few = '☀️', sct = '⛅', bkn = '☁️', ovc = '☁️', ra = '🌧️', shra = '🌦️', hi_shwrs = '🌦️',
	minus_ra = '🌧️', ra_fzra = '🌧️', fzra = '🌧️', raip = '🌧️', ip = '🌧️', tsra = '⛈️', scttsra = '⛈️', hi_tsra = '⛈️',
	sn = '❄️', ra_sn = '❄️', rasn = '❄️', snip = '❄️', blizzard = '❄️', fg = '🌫️', hz = '🌫️', du = '🌫️', fu = '🌫️',
	wind_skc = '💨', wind_few = '💨', wind_sct = '💨', wind_bkn = '💨', wind_ovc = '💨', hot = '☀️', cold = '☁️' }
local NIGHT_SIGNS = { skc = '🌙', few = '🌙' }

-- "hi_nshwrs" is the night's hi_shwrs: there the "n" is after the "hi_".
local function oneSign( icon, daytime )
	icon = icon:gsub( '^hi_n', 'hi_' )
	local bare = SIGNS[icon] and icon or ( icon:sub( 1, 1 ) == 'n' and SIGNS[icon:sub( 2 )] and icon:sub( 2 ) ) or nil
	if not bare then return '' end
	if not daytime and NIGHT_SIGNS[bare] then return NIGHT_SIGNS[bare] end
	return SIGNS[bare]
end

-- A period that turns ("Cloudy then Scattered Showers") has two icons, and two signs.
local function sign( icon, daytime )
	local signs = {}
	for name in tostring( icon or '' ):gmatch( '[%a_]+' ) do
		local s = name ~= 'then' and oneSign( name, daytime ) or ''
		if s ~= '' and s ~= signs[#signs] then signs[#signs + 1] = s end
	end
	return table.concat( signs, ' ' )
end

-- The watches and warnings in force. The NWS's statements and advisories are left to its own page (Justin,
-- #jams-and-events, 24 Dec 2026: "No need for weather statements, but if there's a watch or warning, that's
-- fine"): St. Pete's page wore a Rip Current Statement most of that week.
local function isAlert( name )
	return name:find( '%f[%a]Watch%f[%A]' ) ~= nil or name:find( '%f[%a]Warning%f[%A]' ) ~= nil
end

local function hazards( file )
	local weather = file.weather
	local lines = {}
	for _, hazard in ipairs( list( weather and weather.hazards ) ) do
		local name = tostring( hazard[1] or '' )
		if isAlert( name ) then
			lines[#lines + 1] = span( "pp-nowrap", '⚠ ' .. extlink( hazard[2], esc( name ) ) )
		end
	end
	if #lines == 0 then return '' end
	return div( "pp-scene-hazards", table.concat( lines, ' · ' ) )
end

-- The weather for one night, in a line: its signs, its low, the NWS's few words for it, its chance of rain.
-- It stands under Tonight, under Tomorrow, and on each of the days ahead that the forecast reaches (Justin,
-- #jams-and-events, 24 Dec 2026: "I like the really brief statement for Today and Tomorrow - you can also add
-- those to the days ahead"). It is the night's, since the page is about nights; a day whose night the forecast
-- does not reach has its day. The way to the NWS's own page is in the row at the head of the page, once.
local function weatherFor( file, now, day )
	local at
	for _, period in ipairs( forecast( file, now ) ) do
		if period.day == day and ( not at or not period.daytime ) then at = period end
	end
	if not at then return '' end
	local s = sign( at.icon, at.daytime )
	local bits = {}
	if at.temp ~= '' then
		bits[1] = ( s ~= '' and s .. ' ' or '' ) .. span( "pp-scene-weather-temp", esc( at.temp ) .. '°' )
			.. ( at.daytime and ' by day' or ' at night' )
	elseif s ~= '' then
		bits[1] = s
	end
	if at.words ~= '' then bits[#bits + 1] = esc( at.words ) end
	if at.pop and at.pop > 0 then bits[#bits + 1] = '☂ ' .. at.pop .. '%' end
	return div( "pp-scene-weather", table.concat( bits, ' · ' ) )
end

-- Which of two signs a day is told by, when it has more than one: the one to plan round.
local WEIGHT = { ['☀️'] = 1, ['🌙'] = 1, ['⛅'] = 2, ['☁️'] = 3, ['💨'] = 4, ['🌫️'] = 5, ['🌦️'] = 6, ['🌧️'] = 7,
	['❄️'] = 8, ['⛈️'] = 9 }
local WET, HARD = 6, 8 -- from here up something falls; from here up it is snow or a storm

local function mainSign( period )
	local best = ''
	for name in tostring( period and period.icon or '' ):gmatch( '[%a_]+' ) do
		local s = name ~= 'then' and oneSign( name, period.daytime ) or ''
		if ( WEIGHT[s] or 0 ) > ( WEIGHT[best] or 0 ) then best = s end
	end
	return best
end

-- One day of the row, from its day's period and its night's (either may be missing). @return: its signs
-- (the day's; and the night's too where that is wet after a dry day, or is snow or a storm after rain, so that
-- a sunny day before a night of rain is not "☀️ 100%", as Asheville's 22 December 2026 was), the higher of
-- the two chances of rain or nil, and both halves in the NWS's words, which the day says when it is
-- pointed at.
local function glanceOf( d )
	local signs = { mainSign( d.day or d.night ) }
	if d.day and d.night then
		local s = mainSign( d.night )
		local wet, day = WEIGHT[s] or 0, WEIGHT[signs[1]] or 0
		if wet >= WET and ( day < WET or wet >= HARD and wet > day ) then signs[2] = s end
	end
	local rain = math.max( d.day and d.day.pop or 0, d.night and d.night.pop or 0 )
	local said = {}
	for _, half in ipairs( { d.day or false, d.night or false } ) do
		if half then
			said[#said + 1] = half.name .. ': ' .. half.words
				.. ( ( half.pop or 0 ) > 0 and ', ' .. half.pop .. '% chance of precipitation' or '' )
		end
	end
	return table.concat( signs ), rain > 0 and rain or nil, table.concat( said, '. ' )
end

-- The week's weather, at the head of the page, in one small row: a day's name and signs, its high and its low,
-- its chance of rain, and at the end the way to the NWS's own page. For two days it was a graph, with a bar a
-- day (Justin, #jams-and-events, 24 Dec 2026: "I want it to be a tiny bit of advice; we're not making a
-- weather page here ... make this a sleek little row ... just high, low, and precip %").
local function glance( file, now )
	local days, order = {}, {}
	for _, period in ipairs( forecast( file, now ) ) do
		local day = period.day
		if not days[day] then
			days[day] = {}
			order[#order + 1] = day
		end
		days[day][period.daytime and 'day' or 'night'] = period
	end
	if #order == 0 then return '' end
	local cells = {}
	for _, day in ipairs( order ) do
		local d = days[day]
		local high, low = d.day and tonumber( d.day.temp ), d.night and tonumber( d.night.temp )
		local signs, rain, said = glanceOf( d )
		local temps = {}
		if high then temps[#temps + 1] = span( "pp-scene-glance-high", high .. '°' ) end
		if low then temps[#temps + 1] = span( "pp-scene-glance-low", low .. '°' ) end
		cells[#cells + 1] = '<div class="' .. classes( "pp-scene-glance-day", day == now.night and "pp-scene-glance-day--tonight" )
			.. '" title="' .. esc( said ) .. '">'
			.. span( "pp-nowrap", span( "pp-scene-glance-name", DAYS[weekday( day )]:sub( 1, 3 ) ) .. ' ' .. signs ) .. ' '
			.. span( "pp-nowrap", table.concat( temps, ' ' ) )
			.. ( rain and ' ' .. span( classes( "pp-nowrap", "pp-scene-glance-rain" ), '☂' .. rain .. '%' ) or '' )
			.. '</div>'
	end
	return hazards( file ) .. div( "pp-scene-glance", div( "pp-scene-glance-days", table.concat( cells ) )
		.. div( "pp-scene-glance-whose", extlink( file.weather.page, 'Weather Service' ) ) )
end

---------------------------------------------------------------------------------------------------------
-- Who's playing: a night's bands and pickers with pages here, their pictures, their members, their graphs
---------------------------------------------------------------------------------------------------------

local GRAPH = 'https://pickipedia.xyz/bacon?p='
local CARDS = 6 -- bacon cards, at most, under one night: the rest are a link each

local function graphLink( name, words )
	return extlink( GRAPH .. mw.uri.encode( name, 'QUERY' ), words or 'bacon graph' )
end

local function faces( frame, file, rows )
	local names, seen = {}, {}
	for _, row in ipairs( rows ) do
		for _, name in ipairs( row.known ) do
			if file.faces[name] and not seen[name] then
				seen[name] = true
				names[#names + 1] = name
			end
		end
	end
	if #names == 0 then return '' end
	local tiles, cards = {}, {}
	local function card( name )
		if #cards >= CARDS or seen['card:' .. name] or not frame then return false end
		seen['card:' .. name] = true
		local html = frame:callParserFunction( '#connectome', name )
		if html and html ~= '' then
			cards[#cards + 1] = html
			return true
		end
		return false
	end
	-- A band's or a picker's tile: its picture, its name, and its graph: its card where the wiki has one, or a
	-- link into the big graph. A band's members after it, each the same in small. A tile with nothing of
	-- that to show is left out: its name is on the night's line already.
	for _, name in ipairs( names ) do
		local face = file.faces[name]
		local bits, shows = {}, false
		if face.image then
			shows = true
			bits[#bits + 1] = span( "pp-scene-face-picture", '[[File:' .. face.image .. '|frameless|120x120px|link=' .. name .. '|' .. esc( name ) .. ']]' )
		end
		local head = span( "pp-scene-name", wikilink( name, esc( name ) ) )
		local carded = face.page and card( name )
		if face.graph and not carded then head = head .. ' ' .. span( "pp-scene-where", graphLink( name ) ) end
		shows = shows or carded or face.graph
		bits[#bits + 1] = block( head )
		local members = list( face.members )
		if #members > 0 then
			local who = {}
			for _, member in ipairs( members ) do
				local their = file.faces[member] or {}
				-- A member with no page here is a link into the big graph, where it has them.
				local words = their.page and wikilink( member, esc( member ) )
					or ( their.graph and graphLink( member, esc( member ) ) ) or esc( member )
				if their.image then
					words = '[[File:' .. their.image .. '|frameless|36x36px|link=' .. member .. '|' .. esc( member ) .. ']] ' .. words
				end
				local shown = their.page and card( member )
				if their.page and their.graph and not shown then words = words .. ' ' .. graphLink( member, 'graph' ) end
				shows = shows or their.image or shown or their.graph
				who[#who + 1] = span( "pp-nowrap", words )
			end
			bits[#bits + 1] = div( "pp-scene-detail", table.concat( who, ' · ' ) )
		end
		if shows then tiles[#tiles + 1] = div( "pp-scene-face", table.concat( bits ) ) end
	end
	if #tiles == 0 and #cards == 0 then return '' end
	return div( "pp-scene-faces", block( kicker( 'who\'s playing  ·  a name with no page here opens its bacon graph' ) )
		.. table.concat( tiles )
		.. ( #cards > 0 and div( "pp-scene-cards", table.concat( cards ) ) or '' ) )
end

---------------------------------------------------------------------------------------------------------
-- Tonight, tomorrow, and the days after them
---------------------------------------------------------------------------------------------------------

local function oneNight( frame, file, now, offset )
	local day = now.night + offset
	local on = nightsOn( file.rows, day )
	local out = { '\n== ' .. ( offset == 0 and 'Tonight' or 'Tomorrow' ) .. ' ==\n' }
	out[#out + 1] = '<span id="d' .. isoOf( day ) .. '"></span>'
	out[#out + 1] = div( "pp-scene-subhead", kicker( dayWords( day ) .. '  ·  ' .. plural( #on, 'event' ), true ) )
	if offset == 0 and now.day ~= now.night then
		out[#out + 1] = div( classes( "pp-scene-aside", "pp-scene-now" ),
			'It\'s ' .. dayWords( now.day ) .. ', the small hours: tonight lasts until three.' )
	end
	out[#out + 1] = weatherFor( file, now, day )
	if #on == 0 then
		out[#out + 1] = div( "pp-scene-note", offset == 0
			and 'Nothing on the calendars we read for tonight. That is not the same as nothing on: see the rooms below.'
			or 'Nothing on the calendars we read for tomorrow yet.' )
	else
		local lines = {}
		for _, row in ipairs( on ) do lines[#lines + 1] = nightLine( row, true ) end
		out[#out + 1] = div( "pp-scene-nights", table.concat( lines ) )
	end
	out[#out + 1] = faces( frame, file, on )
	return table.concat( out )
end

local function ahead( file, now, days )
	local cards = {}
	for offset = 2, days - 1 do
		local day = now.night + offset
		local on = nightsOn( file.rows, day )
		if #on > 0 then
			local lines = {}
			for _, row in ipairs( on ) do lines[#lines + 1] = nightLine( row, false ) end
			cards[#cards + 1] = div( "pp-scene-card",
				'<span id="d' .. isoOf( day ) .. '"></span>'
				.. div( "pp-scene-card-head",
					span( "pp-scene-card-day", dayWords( day ) )
					.. kicker( plural( #on, 'event' ) ) )
				.. weatherFor( file, now, day )
				.. table.concat( lines ) )
		end
	end
	if #cards == 0 then return '' end
	return '\n== The days ahead ==\n' .. div( "pp-scene-days", table.concat( cards ) )
end

local WEEK = { 1, 2, 3, 4, 5, 6, 0 } -- Monday first, as weekday()

local function standing( file, now )
	if #file.standing == 0 then return '' end
	local byDay, byDate, loose = {}, {}, {} -- by the date: "1st and 7th of every month", whatever weekday that is
	for _, night in ipairs( file.standing ) do
		local wd = tonumber( night.wd ) or -1
		if wd >= 0 then
			local key = ( wd + 1 ) % 7 -- the file counts Monday 0; weekday() counts Sunday 0
			byDay[key] = byDay[key] or {}
			table.insert( byDay[key], night )
		elseif night.placed then
			byDate[#byDate + 1] = night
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
	for _, group in ipairs( { { byDate, 'by the date, whatever the weekday' }, { loose, 'no weekday on its page yet' } } ) do
		if #group[1] > 0 then
			local lines = {}
			for _, night in ipairs( group[1] ) do lines[#lines + 1] = line( night ) end
			out = out .. div( "pp-scene-loose", kicker( group[2] ) .. table.concat( lines ) )
		end
	end
	return out
end

local READERS = { dostuff = 'a listing\'s feed', tribe = 'its own events feed', ical = 'its calendar file',
	squarespace = 'its own site\'s feed', jsonld = 'its page\'s markup', rhp = 'its own show list',
	carbonhouse = 'its site\'s event list', tunehatch = 'its TuneHatch calendar', shotgun = 'its Shotgun listing',
	grass = 'Grass\'s directory of bluegrass jams, which anyone can add to',
	pattern = 'its page, by the pattern its wiki page carries', picture = 'a picture of it, written out on a page here' }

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
			links[#links + 1] = span( "pp-scene-ahead", count .. ' coming up' )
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

-- A picker's pieces in the big graph, each kind as the bacon graph's key draws it (Cryptograss:Bacon graphs/Priority,
-- "Colours"): a mark in the key's colour and a count in ink beside it, the mark's words on hover. A not-free show
-- and a record not known to be free are both drawn dotted, as the key draws "the rest".
local MARKS = {
	{ 'pr', "pp-scene-mark--pr", 'Permanent record', 'Permanent records' },
	{ 'ps', "pp-scene-mark--ps", 'Permanent show', 'Permanent shows' },
	{ 'fr', "pp-scene-mark--fr", 'Full record', 'Full records' },
	{ 'fs', "pp-scene-mark--fs", 'Full show', 'Full shows' },
	{ 'us', "pp-scene-mark--rest", 'show not known to be free', 'shows not known to be free' },
	{ 'ur', "pp-scene-mark--rest", 'record not known to be free', 'records not known to be free' },
}

local function mark( kind, words )
	return '<span class="' .. classes( "pp-scene-mark", kind ) .. '" title="' .. words .. '"></span>'
end

local function tally( counts )
	local out = {}
	for _, m in ipairs( MARKS ) do
		local n = tonumber( type( counts ) == 'table' and counts[m[1]] ) or 0
		if n > 0 then
			local words = n .. ' ' .. ( n == 1 and m[3] or m[4] )
			out[#out + 1] = '<span class="pp-scene-count" title="' .. words .. '">' .. mark( m[2], words ) .. n .. '</span>'
		end
	end
	return table.concat( out, ' ' )
end

-- The pickers whose page names this scene, in the order the Dumb ranked them: as the bacon graphs rank a
-- connection, what's free first (Justin, #jams-and-events, 20 Dec 2026, 01:09Z). Each with their tally and a way
-- into their graph; one the graph doesn't have is their name alone.
local function pickers( file, scene )
	if #file.pickers == 0 then return '' end
	local rows, counted = {}, 0
	for _, name in ipairs( file.pickers ) do
		local counts = file.tallies[name]
		local bits = { span( "pp-scene-name", wikilink( name ) ) }
		if counts then
			counted = counted + 1
			bits[#bits + 1] = span( "pp-scene-marks", tally( counts ) )
			bits[#bits + 1] = span( "pp-scene-where", graphLink( name, 'graph' ) )
		end
		rows[#rows + 1] = div( "pp-scene-picker", table.concat( bits, ' ' ) )
	end
	local key = {}
	for _, m in ipairs( { MARKS[1], MARKS[2], MARKS[3], MARKS[4], MARKS[5] } ) do
		key[#key + 1] = span( "pp-nowrap", mark( m[2], m[3] ) .. ( m[1] == 'us' and 'not known to be free' or m[4] ) )
	end
	local head = plural( #rows, 'picker' ) .. ' whose page says ' .. esc( scene )
	if counted > 0 then head = head .. '  ·  what\'s free first, as the bacon graphs rank it' end
	return '\n== Pickers ==\n' .. div( "pp-scene-subhead", kicker( head ) )
		.. ( counted > 0 and div( "pp-scene-key", table.concat( key, ' ' )
			.. ' ' .. span( "pp-scene-where", '[[Cryptograss:Bacon graphs/Priority|the order]]' ) ) or '' )
		.. div( "pp-scene-pickers", table.concat( rows ) )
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
				.. span( "pp-scene-tally", '(' .. plural( tonumber( room.nights ) or 0, 'event' ) .. ')' ) )
		end
		out[#out + 1] = div( "pp-scene-learn", kicker( 'named by a listing, with no page of that name yet' ) )
			.. div( "pp-scene-names", table.concat( names, ' ' .. span( "pp-scene-muted", '·' ) .. ' ' ) )
			.. div( "pp-scene-hint", 'A page or a redirect of exactly that name puts its events in the room.' )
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
		local bits = {}
		if source.page == file.raw.scene then
			-- One of the scene's own listings (scene-sources on its page), which names the rooms of others: not
			-- the scene's calendar, so it goes by the site it is on.
			local site = ( tostring( source.base or source.url or '' ):gsub( '^%a+://', '' ):gsub( '^www%.', '' ):gsub( '/.*$', '' ) )
			bits[#bits + 1] = 'The scene\'s own listing at ' .. extlink( source.url, esc( site ~= '' and site or 'its site' ) )
		else
			bits[#bits + 1] = wikilink( source.page )
			bits[#bits + 1] = extlink( source.url, 'its calendar' )
		end
		if source.reader and source.reader ~= '' then
			bits[#bits + 1] = 'read from ' .. ( READERS[source.reader] or esc( source.reader ) )
				.. ( source.feed ~= source.url and ' (' .. extlink( source.feed, 'the feed' ) .. ')' or '' )
			bits[#bits + 1] = ( tonumber( source.found ) or 0 ) .. ' listed, ' .. ( tonumber( source.kept ) or 0 ) .. ' kept'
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
		.. 'and copies what they say. Fix a wrong event at its source; add a room by giving its page a calendar.'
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
	local out = {}
	if not file then
		out[#out + 1] = div( "pp-scene-note",
			'No calendar has been read for this scene yet. [[PickiPedia:Scene Dumb|The Scene Dumb]] reads it once the scene\'s rooms have pages.' )
		out[#out + 1] = about( args, nil, now )
		return div( "pp-scene", table.concat( out ) .. '\n' )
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
			out[#out + 1] = glance( file, now )
			out[#out + 1] = oneNight( frame, file, now, 0 )
			if days > 1 then out[#out + 1] = oneNight( frame, file, now, 1 ) end
			out[#out + 1] = ahead( file, now, days )
		end
		out[#out + 1] = standing( file, now )
	end
	out[#out + 1] = rooms( file )
	out[#out + 1] = festivals( file )
	out[#out + 1] = pickers( file, scene )
	out[#out + 1] = about( args, file, now )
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

---------------------------------------------------------------------------------------------------------
-- The scene nearest you, for the top of the Main Page (Justin, #interfaces, 28 Dec 2026: "a slick, small
-- section just above bacon ... geolocate and display a really brief summary of the nearest scene")
---------------------------------------------------------------------------------------------------------

local NEAR_NIGHTS = 3 -- lines under one scene
local EVENING = '17:00'

-- Whether an event is over: past its end, or three hours past a start that gives no end. An hour with no
-- time given is not over until the night is. `hour` counts on past 24 in the small hours of the same night.
local function isOver( row, hour )
	local function at( hhmm )
		local h, m = tostring( hhmm or '' ):match( '^(%d%d):(%d%d)$' )
		return h and tonumber( h ) + tonumber( m ) / 60 or nil
	end
	local start, finish = at( row.start ), at( row['end'] )
	if not start then return false end
	if not finish then finish = start + 3 elseif finish <= start then finish = finish + 24 end
	return hour >= finish
end

-- The next night with anything still to come: its day, the few of its events to show, in the order of the
-- hour, and how many there are in all. Where there are more than fit, a jam, a session or a picker with a page
-- here goes first, then what starts at five or after, then the rest. "Closed for the holidays" on a room's
-- calendar is no event.
local function nextNight( rows, now, limit )
	local days, on = {}, {}
	for _, row in ipairs( rows ) do
		local over = row.day == now.night and isOver( row, now.hour + 24 * ( now.day - now.night ) )
		local closed = tostring( row.title or '' ):lower():find( '%f[%a]closed%f[%A]' )
		if row.day >= now.night and not over and not closed and row.status ~= 'cancelled' and row.status ~= 'postponed' then
			if not on[row.day] then
				on[row.day] = {}
				days[#days + 1] = row.day
			end
			table.insert( on[row.day], row )
		end
	end
	if #days == 0 then return nil, {}, 0 end
	table.sort( days )
	local all, picked, taken = on[days[1]], 0, {}
	for rank = 1, 3 do
		for i, row in ipairs( all ) do
			local is = ( KIND[row.kind] or #row.known > 0 ) and 1 or ( row.start or '' ) >= EVENING and 2 or 3
			if is == rank and picked < limit then
				picked = picked + 1
				taken[i] = true
			end
		end
	end
	local shown = {}
	for i, row in ipairs( all ) do
		if taken[i] then shown[#shown + 1] = row end
	end
	return days[1], shown, #all
end

-- "St. Pete (27.76,-82.64);Nashville (36.17,-86.79)", as an #ask in plainlist gives them.
local function scenesFrom( text )
	local out = {}
	for item in tostring( text or '' ):gmatch( '[^;]+' ) do
		local name, lat, lon = item:match( '^%s*(.-)%s*%((%-?[%d.]+),%s*(%-?[%d.]+)%)%s*$' )
		if name and name ~= '' and tonumber( lat ) and tonumber( lon ) then
			out[#out + 1] = { name = name, lat = lat, lon = lon }
		end
	end
	return out
end

local function nearSky( file, now )
	local d = {}
	for _, period in ipairs( forecast( file, now ) ) do
		if period.day == now.night then d[period.daytime and 'day' or 'night'] = period end
	end
	if not d.day and not d.night then return '' end
	local signs, rain, said = glanceOf( d )
	local bits = { signs }
	for _, half in ipairs( { d.day or false, d.night or false } ) do
		if half and tonumber( half.temp ) then bits[#bits + 1] = tonumber( half.temp ) .. '°' end
	end
	if rain then bits[#bits + 1] = '☂' .. rain .. '%' end
	return '<span class="pp-scene-near-sky" title="' .. esc( said ) .. '">' .. table.concat( bits, ' ' ) .. '</span>'
end

local function nearLine( row )
	local title = esc( row.title )
	local bits = { span( "pp-scene-name", row.page and row.page ~= '' and wikilink( row.page, title ) or extlink( row.url, title ) ) }
	if KIND[row.kind] then bits[#bits + 1] = chip( KIND[row.kind] ) end
	if row.status == 'sold out' then bits[#bits + 1] = chip( 'SOLD OUT', true ) end
	if row.venue and row.venue ~= '' then
		bits[#bits + 1] = span( "pp-scene-where", ( row.venue_page and row.venue_page ~= '' )
			and wikilink( row.venue_page, esc( row.venue ) ) or esc( row.venue ) )
	end
	local time = clock( row.start )
	return div( "pp-scene-near-night", span( classes( "pp-scene-time", "pp-scene-near-time" ), time ~= '' and time or '·' )
		.. span( "pp-scene-near-what", table.concat( bits, ' ' ) ) )
end

-- {{#invoke:Scene|nearest|now=…|scenes=…}}: every scene in brief, one laid over another, the first of them
-- showing. Which is nearest is worked out in the reader's own browser (resources/scenes/), so this is one page
-- for everybody and nobody's place is told to the wiki. A scene whose file is missing or run out is left out.
function p.nearest( frame )
	local args = argsOf( frame )
	local out = {}
	for _, scene in ipairs( scenesFrom( args.scenes ) ) do
		local file = load( scene.name )
		local now = file and nowIn( file.tz, args.now )
		if now then
			now.night = now.hour < 3 and now.day - 1 or now.day
			local day, shown, count = nextNight( file.rows, now, NEAR_NIGHTS )
			if day then
				local daytime = #shown > 0 and ( shown[1].start or '' ) ~= '' and shown[1].start < EVENING
				local when = day == now.night and ( daytime and 'Today' or 'Tonight' ) or day == now.night + 1 and 'Tomorrow' or dayWords( day, true )
				local lines = {}
				for _, row in ipairs( shown ) do lines[#lines + 1] = nearLine( row ) end
				local more = count > #shown and '+ ' .. ( count - #shown ) .. ' more' or 'the days ahead'
				out[#out + 1] = '<div class="' .. classes( "pp-scene-near-one", #out == 0 and "pp-scene-near-one--on" )
					.. '" data-scene="' .. esc( scene.name ) .. '" data-lat="' .. scene.lat .. '" data-lon="' .. scene.lon .. '">'
					.. div( "pp-scene-near-head", span( "pp-scene-near-name", wikilink( scene.name ) ) .. nearSky( file, now ) )
					.. hazards( file )
					.. div( "pp-scene-near-when", kicker( when ) .. span( "pp-scene-near-more", wikilink( scene.name, more .. ' →' ) ) )
					.. table.concat( lines ) .. '</div>'
			end
		end
	end
	if #out == 0 then return '' end
	return div( classes( "pp-scene", "pp-scene-near" ), div( "pp-scene-near-bar",
		span( "pp-scene-near-title", '[[:Category:Scenes|Scenes]]' ) ) .. div( "pp-scene-near-all", table.concat( out ) ) )
end

-- For the tests, and for anything that wants the arithmetic.
p._isOver, p._nextNight, p._scenesFrom = isOver, nextNight, scenesFrom
p._tally = tally
p._glanceOf, p._isAlert = glanceOf, isAlert
p._daysFromCivil, p._civilFromDays, p._weekday, p._offsetAt, p._nowIn, p._clock = daysFromCivil, civilFromDays,
	weekday, offsetAt, nowIn, clock

return p

-- Gaya output Flex osm2pgsql 2.x untuk NusaSpasial (Indonesia)
-- Menggantikan output legacy 'pgsql' + hstore dengan kolom bertipe jelas + JSONB + EPSG:3857.
-- Kompatibel dengan Martin MVT tile server dan PostGIS 3.4+.

local tables = {}

-- Hapus tag metadata impor yang tidak dibutuhkan untuk memperkecil ukuran tabel
local delete_keys = {
    'created_by',
    'odbl',
    'odbl:note',
    'source',
    'source:date',
    'source:geometry',
    'source:name',
    'fixme',
    'FIXME',
    'note',
    'note:id',
}

local clean_tags = osm2pgsql.make_clean_tags_func(delete_keys)

local function has_area_tags(tags)
    return tags.area == 'yes'
        or tags.building ~= nil
        or tags.landuse ~= nil
        or tags.natural ~= nil
        or tags.water ~= nil
        or tags.waterway == 'riverbank'
        or tags.leisure ~= nil
        or tags.amenity ~= nil
        or tags.tourism ~= nil
        or tags.boundary == 'administrative'
        or tags.boundary == 'national_park'
        or tags.place == 'island'
        or tags.place == 'islet'
end

local function highway_z_order(highway)
    local order = {
        motorway = 90,
        motorway_link = 85,
        trunk = 80,
        trunk_link = 75,
        primary = 70,
        primary_link = 65,
        secondary = 60,
        secondary_link = 55,
        tertiary = 50,
        tertiary_link = 45,
        unclassified = 40,
        residential = 35,
        living_street = 30,
        service = 20,
        track = 15,
        footway = 10,
        path = 10,
    }
    return order[highway] or 0
end

local function detect_poi_category(tags)
    if tags.amenity == 'hospital' or tags.amenity == 'clinic' or tags.amenity == 'pharmacy' or tags.healthcare then
        return 'kesehatan', tags.amenity or tags.healthcare
    elseif tags.amenity == 'school' or tags.amenity == 'university' or tags.amenity == 'college' then
        return 'pendidikan', tags.amenity
    elseif tags.amenity == 'townhall' or tags.office == 'government' or tags.government then
        return 'pemerintahan', tags.amenity or tags.office or tags.government
    elseif tags.aeroway == 'aerodrome' or tags.railway == 'station' or tags.amenity == 'ferry_terminal' or tags.amenity == 'bus_station' or tags.highway == 'bus_stop' then
        return 'transportasi', tags.aeroway or tags.railway or tags.amenity or tags.highway
    elseif tags.power or tags.substation then
        return 'energi', tags.power or tags.substation
    elseif tags.industrial == 'warehouse' or tags.building == 'warehouse' or tags.amenity == 'logistics' then
        return 'logistik', tags.industrial or tags.building or tags.amenity
    elseif tags.shop or tags.amenity == 'marketplace' or tags.amenity == 'bank' then
        return 'niaga', tags.shop or tags.amenity
    elseif tags.place then
        return 'wilayah', tags.place
    elseif tags.tourism then
        return 'wisata', tags.tourism
    end
    return nil, nil
end

tables.points = osm2pgsql.define_table({
    name = 'planet_osm_point',
    ids = { type = 'node', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'category', type = 'text' },
        { column = 'subcategory', type = 'text' },
        { column = 'place', type = 'text' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'point', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'category', method = 'btree' },
        { column = 'tags', method = 'gin' },
    },
})

tables.lines = osm2pgsql.define_table({
    name = 'planet_osm_line',
    ids = { type = 'way', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'highway', type = 'text' },
        { column = 'railway', type = 'text' },
        { column = 'waterway', type = 'text' },
        { column = 'natural', type = 'text' },
        { column = 'boundary', type = 'text' },
        { column = 'z_order', type = 'int4' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'linestring', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'highway', method = 'btree' },
        { column = 'waterway', method = 'btree' },
        { column = 'tags', method = 'gin' },
    },
})

tables.roads = osm2pgsql.define_table({
    name = 'planet_osm_roads',
    ids = { type = 'way', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'ref', type = 'text' },
        { column = 'highway', type = 'text' },
        { column = 'railway', type = 'text' },
        { column = 'boundary', type = 'text' },
        { column = 'admin_level', type = 'int4' },
        { column = 'z_order', type = 'int4' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'linestring', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'highway', method = 'btree' },
    },
})

tables.polygons = osm2pgsql.define_table({
    name = 'planet_osm_polygon',
    ids = { type = 'area', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'natural', type = 'text' },
        { column = 'landuse', type = 'text' },
        { column = 'building', type = 'text' },
        { column = 'water', type = 'text' },
        { column = 'leisure', type = 'text' },
        { column = 'boundary', type = 'text' },
        { column = 'admin_level', type = 'int4' },
        { column = 'way_area', type = 'real' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'multipolygon', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'landuse', method = 'btree' },
        { column = 'natural', method = 'btree' },
        { column = 'boundary', method = 'btree' },
        { column = 'tags', method = 'gin' },
    },
})

local major_highways = {
    motorway = true,
    motorway_link = true,
    trunk = true,
    trunk_link = true,
    primary = true,
    primary_link = true,
    secondary = true,
    secondary_link = true,
    tertiary = true,
}

function osm2pgsql.process_node(object)
    local tags = object.tags
    if clean_tags(tags) then
        return
    end

    local category, subcategory = detect_poi_category(tags)
    if not category and not tags.name and not tags.natural then
        return
    end

    tables.points:insert({
        name = tags.name or tags['name:id'],
        category = category,
        subcategory = subcategory,
        place = tags.place,
        tags = tags,
        geom = object:as_point(),
    })
end

function osm2pgsql.process_way(object)
    local tags = object.tags
    if clean_tags(tags) then
        return
    end

    local is_closed = object.is_closed
    local area_feature = is_closed and has_area_tags(tags)

    -- Simpan garis pantai, jalan, rel, sungai, dan batas ke tabel garis
    if tags.highway or tags.railway or tags.waterway or tags.natural == 'coastline' or (tags.boundary and not area_feature) then
        local geom = object:as_linestring()
        local z = highway_z_order(tags.highway)
        tables.lines:insert({
            name = tags.name or tags['name:id'],
            highway = tags.highway,
            railway = tags.railway,
            waterway = tags.waterway,
            natural = tags.natural,
            boundary = tags.boundary,
            z_order = z,
            tags = tags,
            geom = geom,
        })

        if major_highways[tags.highway] or tags.railway == 'rail' or tags.boundary == 'administrative' then
            tables.roads:insert({
                name = tags.name or tags['name:id'],
                ref = tags.ref,
                highway = tags.highway,
                railway = tags.railway,
                boundary = tags.boundary,
                admin_level = tonumber(tags.admin_level),
                z_order = z,
                tags = tags,
                geom = geom,
            })
        end
    end

    -- Simpan poligon tertutup (bangunan, tata guna lahan, perairan, taman, batas, pulau)
    if area_feature and tags.area ~= 'no' then
        local raw_geom = object:as_polygon()
        if raw_geom then
            local geom = raw_geom:transform(3857)
            tables.polygons:insert({
                name = tags.name or tags['name:id'],
                natural = tags.natural,
                landuse = tags.landuse,
                building = tags.building,
                water = tags.water,
                leisure = tags.leisure,
                boundary = tags.boundary,
                admin_level = tonumber(tags.admin_level),
                way_area = geom:area(),
                tags = tags,
                geom = geom,
            })
        end
    end
end

function osm2pgsql.process_relation(object)
    local tags = object.tags
    if clean_tags(tags) then
        return
    end

    local rel_type = tags.type
    if rel_type == 'multipolygon' or rel_type == 'boundary' then
        local raw_geom = object:as_multipolygon()
        if raw_geom then
            local geom = raw_geom:transform(3857)
            tables.polygons:insert({
                name = tags.name or tags['name:id'],
                natural = tags.natural,
                landuse = tags.landuse,
                building = tags.building,
                water = tags.water,
                leisure = tags.leisure,
                boundary = tags.boundary,
                admin_level = tonumber(tags.admin_level),
                way_area = geom:area(),
                tags = tags,
                geom = geom,
            })
        end
    end
end

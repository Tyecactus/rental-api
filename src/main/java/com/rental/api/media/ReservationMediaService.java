package com.rental.api.media;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceNotFoundException;
import com.rental.api.reservation.ReservationService;

@Service
public class ReservationMediaService {
    private static final int MAX_BYTES = 25 * 1024 * 1024;
    private final JdbcTemplate jdbc;
    private final ReservationService reservations;

    public ReservationMediaService(JdbcTemplate jdbc, ReservationService reservations) {
        this.jdbc = jdbc;
        this.reservations = reservations;
    }

    public List<ReservationMedia> list(UUID companyId, UUID reservationId) {
        reservations.getById(companyId, reservationId);
        return jdbc.query("select id,handover_kind,file_name,content_type,file_size,created_at "
                + "from reservation_media where company_id=? and reservation_id=? order by created_at,id",
                (rs, row) -> map(rs), companyId, reservationId);
    }

    @Transactional
    public ReservationMedia add(UUID companyId, UUID reservationId, HandoverKind kind, MultipartFile file) {
        var reservation = reservations.getById(companyId, reservationId);
        if (reservation.pickedUpAt() == null || (kind == HandoverKind.RETURN && reservation.returnedAt() == null)) {
            throw new InvalidRequestException("Registra primero la entrega o devolución correspondiente");
        }
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw new InvalidRequestException("Cada archivo debe pesar hasta 25 MB");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new InvalidRequestException("No se pudo leer el archivo");
        }
        String type = mediaType(bytes);
        if (type == null) throw new InvalidRequestException("Usa una imagen JPG, PNG o WebP, o un video MP4, MOV o WebM");
        String name = file.getOriginalFilename();
        name = name == null ? "archivo" : name.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").trim();
        if (name.isEmpty()) name = "archivo";
        if (name.length() > 180) name = name.substring(0, 180);
        UUID id = UUID.randomUUID();
        jdbc.update("insert into reservation_media (id,company_id,reservation_id,handover_kind,file_name,content_type,file_size,content) "
                + "values (?,?,?,?,?,?,?,?)", id, companyId, reservationId, kind.name(), name, type, bytes.length, bytes);
        return jdbc.queryForObject("select id,handover_kind,file_name,content_type,file_size,created_at "
                + "from reservation_media where id=?", (rs, row) -> map(rs), id);
    }

    public StoredMedia get(UUID companyId, UUID reservationId, UUID id) {
        var rows = jdbc.query("select file_name,content_type,content from reservation_media "
                + "where company_id=? and reservation_id=? and id=?",
                (rs, row) -> new StoredMedia(rs.getString("file_name"), rs.getString("content_type"), rs.getBytes("content")),
                companyId, reservationId, id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Archivo no encontrado");
        return rows.getFirst();
    }

    public void remove(UUID companyId, UUID reservationId, UUID id) {
        if (jdbc.update("delete from reservation_media where company_id=? and reservation_id=? and id=?",
                companyId, reservationId, id) == 0) throw new ResourceNotFoundException("Archivo no encontrado");
    }

    private static ReservationMedia map(ResultSet rs) throws SQLException {
        return new ReservationMedia(rs.getObject("id", UUID.class), HandoverKind.valueOf(rs.getString("handover_kind")),
                rs.getString("file_name"), rs.getString("content_type"), rs.getInt("file_size"),
                rs.getObject("created_at", OffsetDateTime.class));
    }

    private static boolean starts(byte[] bytes, int... prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) if ((bytes[i] & 255) != prefix[i]) return false;
        return true;
    }

    private static String ascii(byte[] bytes, int start, int end) {
        return new String(Arrays.copyOfRange(bytes, start, end), StandardCharsets.US_ASCII);
    }

    private static String mediaType(byte[] bytes) {
        if (starts(bytes, 0xff, 0xd8, 0xff)) return "image/jpeg";
        if (starts(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
        if (bytes.length >= 12 && ascii(bytes, 0, 4).equals("RIFF") && ascii(bytes, 8, 12).equals("WEBP")) return "image/webp";
        if (bytes.length >= 12 && ascii(bytes, 4, 8).equals("ftyp")) {
            String brand = ascii(bytes, 8, 12);
            if (brand.equals("qt  ")) return "video/quicktime";
            if (brand.matches("iso[0-9m]|mp4[12]|avc1|M4V |MSNV|dash")) return "video/mp4";
        }
        if (starts(bytes, 0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
        return null;
    }

    public record StoredMedia(String fileName, String contentType, byte[] content) {}
}

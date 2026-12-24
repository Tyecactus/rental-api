package com.rental.api.company;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceNotFoundException;

@Service
public class CompanyAppearanceService {
    private final JdbcTemplate jdbc;

    public CompanyAppearanceService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public CompanyAppearance get(UUID companyId) {
        var rows = jdbc.query("select brand_color, brand_logo is not null as has_logo from companies where id=?",
                (rs, row) -> new CompanyAppearance(rs.getString("brand_color"), rs.getBoolean("has_logo")), companyId);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Company not found");
        return rows.getFirst();
    }

    public CompanyAppearance update(UUID companyId, String color) {
        if (jdbc.update("update companies set brand_color=? where id=?", color, companyId) == 0) {
            throw new ResourceNotFoundException("Company not found");
        }
        return get(companyId);
    }

    public byte[] logo(UUID companyId) {
        var rows = jdbc.query("select brand_logo from companies where id=?",
                (rs, row) -> rs.getBytes("brand_logo"), companyId);
        if (rows.isEmpty() || rows.getFirst() == null) throw new ResourceNotFoundException("Logo no encontrado");
        return rows.getFirst();
    }

    public CompanyAppearance saveLogo(UUID companyId, MultipartFile file) {
        if (file.isEmpty() || file.getSize() > 5 * 1024 * 1024) {
            throw new InvalidRequestException("Selecciona una imagen de hasta 5 MB");
        }
        byte[] logo;
        try (var input = ImageIO.createImageInputStream(file.getInputStream())) {
            if (input == null) throw new InvalidRequestException("No se pudo leer la imagen");
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new InvalidRequestException("Usa una imagen PNG o JPEG");
            var reader = readers.next();
            try {
                String format = reader.getFormatName();
                if (!format.equalsIgnoreCase("png") && !format.equalsIgnoreCase("jpeg") && !format.equalsIgnoreCase("jpg")) {
                    throw new InvalidRequestException("Usa una imagen PNG o JPEG");
                }
                reader.setInput(input);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long) width * height > 20_000_000L) {
                    throw new InvalidRequestException("La imagen es demasiado grande");
                }
                BufferedImage original = reader.read(0);
                double scale = Math.min(1.0, 512.0 / Math.max(width, height));
                var resized = new BufferedImage(Math.max(1, (int) Math.round(width * scale)),
                        Math.max(1, (int) Math.round(height * scale)), BufferedImage.TYPE_INT_ARGB);
                Graphics2D graphics = resized.createGraphics();
                try {
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                    graphics.drawImage(original, 0, 0, resized.getWidth(), resized.getHeight(), null);
                } finally {
                    graphics.dispose();
                }
                var output = new ByteArrayOutputStream();
                ImageIO.write(resized, "png", output);
                logo = output.toByteArray();
            } finally {
                reader.dispose();
            }
        } catch (IOException e) {
            throw new InvalidRequestException("No se pudo procesar la imagen");
        }
        if (jdbc.update("update companies set brand_logo=? where id=?", logo, companyId) == 0) {
            throw new ResourceNotFoundException("Company not found");
        }
        return get(companyId);
    }

    public CompanyAppearance removeLogo(UUID companyId) {
        if (jdbc.update("update companies set brand_logo=null where id=?", companyId) == 0) {
            throw new ResourceNotFoundException("Company not found");
        }
        return get(companyId);
    }
}

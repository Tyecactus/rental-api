package com.rental.api.config;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import javax.sql.DataSource;
import org.springframework.boot.jdbc.DataSourceBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

@Configuration
@Profile("cloud")
public class CloudDatabaseConfig {
    @Bean
    DataSource cloudDataSource() {
        String connection = System.getenv("DATABASE_URL");
        if (connection == null || connection.isBlank()) {
            throw new IllegalStateException("DATABASE_URL is required for the cloud profile");
        }
        URI uri = URI.create(connection);
        if (!("postgresql".equals(uri.getScheme()) || "postgres".equals(uri.getScheme()))
                || uri.getHost() == null || uri.getRawUserInfo() == null) {
            throw new IllegalArgumentException("Invalid PostgreSQL connection URL");
        }
        String[] credentials = uri.getRawUserInfo().split(":", 2);
        if (credentials.length != 2) {
            throw new IllegalArgumentException("PostgreSQL connection URL must include credentials");
        }
        String authority = uri.getRawAuthority().substring(uri.getRawAuthority().lastIndexOf('@') + 1);
        String jdbcUrl = "jdbc:postgresql://" + authority + uri.getRawPath()
                + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
        return DataSourceBuilder.create()
                .url(jdbcUrl)
                .username(decode(credentials[0]))
                .password(decode(credentials[1]))
                .build();
    }

    private static String decode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }
}

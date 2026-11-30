using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;


public class AuditLogMappingProfile : Profile
{
    public AuditLogMappingProfile()
    {
        // Entity to response DTO
        CreateMap<auditlog, AuditLogResponseDto>()
            .ForMember(
                dest => dest.UserEmail,
                opt => opt.MapFrom(
                    src => src.User != null ? src.User.Email : null
                )
            );

        // Create DTO to entity
        CreateMap<CreateAuditLogDto, auditlog>()
            .ForMember(dest => dest.AuditLogID, opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt, opt => opt.Ignore())
            .ForMember(dest => dest.User, opt => opt.Ignore());
    }
}
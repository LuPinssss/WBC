using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class UserMappingProfile : Profile
{
    public UserMappingProfile()
    {
        // Entity to response DTO
        CreateMap<user, UserResponseDto>()
            .ForMember(
                dest => dest.RoleName,
                opt => opt.MapFrom(src => src.Role.RoleName)
            )
            .ForMember(
                dest => dest.VerificationStatus,
                opt => opt.MapFrom(src =>
                    src.visitor != null ? src.visitor.VerificationStatus : null)
            );

        // Create DTO to entity
        CreateMap<CreateUserDto, user>()
            .ForMember(dest => dest.UserID, opt => opt.Ignore())
            .ForMember(dest => dest.PasswordHash, opt => opt.Ignore())
            .ForMember(dest => dest.IsActive, opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt, opt => opt.Ignore())
            .ForMember(dest => dest.Role, opt => opt.Ignore())
            .ForMember(dest => dest.auditlogs, opt => opt.Ignore())
            .ForMember(dest => dest.cellassignments, opt => opt.Ignore())
            .ForMember(dest => dest.separationrestrictions, opt => opt.Ignore())
            .ForMember(dest => dest.visitappointments, opt => opt.Ignore())
            .ForMember(dest => dest.visitor, opt => opt.Ignore());

        // Update DTO to entity
        CreateMap<UpdateUserDto, user>()
            .ForMember(dest => dest.UserID, opt => opt.Ignore())
            .ForMember(dest => dest.PasswordHash, opt => opt.Ignore())
            .ForMember(dest => dest.IsActive, opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt, opt => opt.Ignore())
            .ForMember(dest => dest.Role, opt => opt.Ignore())
            .ForMember(dest => dest.auditlogs, opt => opt.Ignore())
            .ForMember(dest => dest.cellassignments, opt => opt.Ignore())
            .ForMember(dest => dest.separationrestrictions, opt => opt.Ignore())
            .ForMember(dest => dest.visitappointments, opt => opt.Ignore())
            .ForMember(dest => dest.visitor, opt => opt.Ignore());

        // Role entity to response DTO
        CreateMap<role, RoleResponseDto>();
    }
}
